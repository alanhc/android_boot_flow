// Android Boot Flow — stage data
// Each stage has timing (t0, t1 in ms), title, summary, code, processes, dmesg

const STAGES = [
  {
    id: 'power',
    t0: 0, t1: 800,
    label: 'Power-On',
    short: 'PMIC',
    title: 'Power-On Reset',
    one_liner: 'PMIC 供電 → SoC 釋放 reset，CPU0 從 reset vector 開始抓第一條指令',
    summary: [
      '使用者按下電源鍵，PMIC (Power Management IC) 偵測到長按 → 開始供電給 SoC。',
      'SoC 內部 PLL 鎖頻、reset 訊號釋放後，主 CPU (通常 Cortex-A core 0) 從硬體定義的 reset vector 開始執行。',
      '此時 DRAM 尚未初始化，只有 SoC 內建的 BootROM (mask ROM) 與少量的 SRAM 可用。',
    ],
    code: {
      lang: 'asm',
      title: 'arch/arm64/kernel/head.S — reset vector (示意)',
      body: `// SoC 出 reset 後 PC 指向 BootROM @ 0x0000_0000
_start:
    // EL3 (Secure Monitor) — 最高權限模式
    mrs   x0, CurrentEL
    lsr   x0, x0, #2          // x0 = 3
    // 設定 stack pointer 指向 SoC SRAM
    ldr   x1, =__sram_top
    mov   sp, x1
    bl    bootrom_main         // 進入 BootROM C code`,
    },
    processes: [
      { pid: '—', name: 'BootROM (mask ROM)', state: 'EL3 / Secure', notes: 'SoC 內建、不可寫' },
    ],
    dmesg: [
      '[PMIC] PWR_KEY held > 500ms, asserting PWR_GOOD',
      '[SoC]  PLL lock, releasing global reset',
      '[CPU0] EL3, PC = 0x0000_0000 (BootROM)',
    ],
  },
  {
    id: 'bootrom',
    t0: 800, t1: 2200,
    label: 'Boot ROM',
    short: 'BL1',
    title: 'Boot ROM (Primary Bootloader / BL1)',
    one_liner: '驗證並載入下一階段 bootloader (XBL/SBL) 到 SRAM',
    summary: [
      'BootROM 是燒錄在 SoC 矽晶圓上的不可變程式碼 (immutable RoT — Root of Trust)。',
      '它讀取 eFuse 中的 OEM public key hash，從 boot media (eMMC / UFS) 讀取下一階段 bootloader (BL2 / XBL)，驗證簽章後載入 SRAM 執行。',
      '這是 Verified Boot 信任鏈的起點：BootROM → BL2 → ABL → Kernel → system/vendor partitions。',
      '若簽章驗證失敗，裝置進入 EDL (Emergency Download) 或 brick。',
    ],
    code: {
      lang: 'c',
      title: 'BootROM 驗證流程 (Qualcomm/MTK 通用模型)',
      body: `// BootROM (硬體 immutable)
int bootrom_main(void) {
    // 1. 讀取 eFuse 取得 OEM root key hash
    uint8_t oem_hash[32];
    efuse_read(EFUSE_OEM_PK_HASH, oem_hash, 32);

    // 2. 從 boot media 讀取 BL2 image header
    struct boot_img_hdr hdr;
    storage_read(BOOT_PARTITION_OFFSET, &hdr, sizeof(hdr));

    // 3. 驗證 BL2 簽章 (RSA-2048 / ECDSA)
    if (verify_signature(&hdr, oem_hash) != 0) {
        enter_edl_mode();    // 進入 9008 download mode
    }

    // 4. 載入 BL2 到 SRAM 並跳轉
    storage_read(hdr.kernel_addr, (void*)BL2_LOAD_ADDR, hdr.kernel_size);
    jump_to((void*)BL2_LOAD_ADDR);
}`,
    },
    processes: [
      { pid: '—', name: 'BootROM', state: 'EL3', notes: 'Root of Trust' },
      { pid: '—', name: 'BL2 / XBL (loading)', state: 'EL3', notes: 'Verified Boot chain' },
    ],
    dmesg: [
      '[BootROM] Reading eFuse OEM_PK_HASH',
      '[BootROM] Loading BL2 from eMMC partition 0',
      '[BootROM] RSA-2048 signature OK',
      '[BootROM] Jumping to BL2 @ 0x1480_0000',
    ],
  },
  {
    id: 'bootloader',
    t0: 2200, t1: 4200,
    label: 'Bootloader',
    short: 'ABL',
    title: 'Bootloader (LK / ABL / U-Boot)',
    one_liner: 'DRAM 初始化、選擇 boot slot (A/B)、驗證 boot.img + vbmeta，跳進 kernel',
    summary: [
      'BL2 完成 DRAM training 與時鐘樹設定後，載入 ABL (Android Bootloader, 通常基於 LK — Little Kernel)。',
      'ABL 讀取 misc partition 判斷要進入 normal / recovery / fastboot mode。',
      'A/B 系統會從 bootctl HAL 取得 active slot (例如 _a 或 _b)，並讀取對應 boot_a / boot_b。',
      'Verified Boot 2.0 (AVB): 驗證 vbmeta partition → 取得 boot / system / vendor 等 partition 的 hashtree (dm-verity) root hash。',
      '若驗證失敗，根據 bootloader state (GREEN / YELLOW / ORANGE / RED) 決定是否啟動或顯示警告。',
      '最後將 kernel + DTB + ramdisk 載入 DRAM，建立 ATAGs / FDT，跳到 kernel entry point。',
    ],
    code: {
      lang: 'c',
      title: 'bootable/bootloader/lk/app/aboot/aboot.c — 簡化版',
      body: `void aboot_init(const struct app_descriptor *app) {
    // 1. 讀 misc partition 的 BCB (Bootloader Control Block)
    struct bootloader_message bcb;
    read_misc(&bcb);
    if (!strcmp(bcb.command, "boot-recovery"))
        boot_into_recovery = 1;

    // 2. A/B slot 選擇
    unsigned slot = get_active_slot();   // 0=_a, 1=_b
    const char *suffix = slot ? "_b" : "_a";

    // 3. AVB (Android Verified Boot 2.0)
    AvbSlotVerifyData *avb_data;
    AvbSlotVerifyResult r = avb_slot_verify(
        ops, requested_partitions, suffix,
        AVB_SLOT_VERIFY_FLAGS_NONE, &avb_data);
    if (r != AVB_SLOT_VERIFY_RESULT_OK)
        boot_verify_fail(r);   // dm-verity root hash mismatch

    // 4. 載入 boot.img (kernel + ramdisk + dtb)
    load_image_and_auth("boot", suffix);

    // 5. 設定 kernel cmdline (含 androidboot.* 參數)
    update_cmdline("androidboot.slot_suffix=_a "
                   "androidboot.verifiedbootstate=green "
                   "androidboot.veritymode=enforcing "
                   "skip_initramfs ...");

    // 6. 跳轉到 kernel
    boot_linux((void*)KERNEL_ADDR, (void*)TAGS_ADDR,
               cmdline, board_machtype(),
               (void*)RAMDISK_ADDR, ramdisk_size);
}`,
    },
    processes: [
      { pid: '—', name: 'aboot (LK)', state: 'EL3 → EL2', notes: 'A/B slot selection' },
      { pid: '—', name: 'AVB verifier', state: 'EL3', notes: 'vbmeta + dm-verity' },
    ],
    dmesg: [
      '[aboot] BCB command = "" (normal boot)',
      '[aboot] Active slot = _a',
      '[avb]   Verifying vbmeta_a … OK',
      '[avb]   boot_a hashtree root = 7f3a…b21c',
      '[avb]   verifiedbootstate = GREEN',
      '[aboot] cmdline += androidboot.slot_suffix=_a',
      '[aboot] Booting Linux @ 0x8000_8000, DTB @ 0x8200_0000',
    ],
  },
  {
    id: 'kernel',
    t0: 4200, t1: 6800,
    label: 'Kernel',
    short: 'Linux',
    title: 'Linux Kernel',
    one_liner: 'kernel 解壓 → start_kernel() → 掛載 generic ramdisk → 執行 /init',
    summary: [
      'Kernel 自解壓 (Image.gz / Image.lz4) 後從 stext 進入 head.S，建立 page table、啟用 MMU。',
      'start_kernel() 依序初始化：scheduler、timer、IRQ、SMP (其他 CPU online)、slab、VFS、driver model。',
      'GKI (Generic Kernel Image, Android 11+): kernel 與 vendor module (.ko) 解耦，從 vendor_boot 載入 vendor_dlkm。',
      '掛載 initramfs (first-stage ramdisk) 為 rootfs，包含 /init、/system (bind mount)、/vendor 的 mount points。',
      'dm-verity 在此階段建立: 在 / 與 /system 上覆蓋 verity device，每次 block 讀取都會驗 hash。',
      '最後 kernel 執行 /init (PID 1)，控制權交給 user space。',
    ],
    code: {
      lang: 'c',
      title: 'init/main.c — start_kernel() 摘要',
      body: `asmlinkage __visible void __init start_kernel(void) {
    setup_arch(&command_line);          // CPU, MMU, memory map
    boot_cpu_init();
    page_alloc_init();
    parse_early_param();                // 解析 cmdline (androidboot.*)
    setup_log_buf(0);
    vfs_caches_init_early();
    sort_main_extable();
    trap_init();
    mm_init();                          // slab, page allocator
    sched_init();
    rcu_init();
    init_IRQ();
    tick_init();
    time_init();
    softirq_init();
    timekeeping_init();
    console_init();                     // printk 開始輸出到 dmesg buffer
    fork_init();                        // task_struct cache
    proc_caches_init();
    buffer_init();
    vfs_caches_init();                  // dcache, inode
    arch_call_rest_init();              // → kernel_init() 作為 PID 1
}

static int __ref kernel_init(void *unused) {
    // 1. 啟動其他 CPU (SMP bring-up)
    smp_init();
    // 2. 掛載 initramfs (first-stage ramdisk)
    prepare_namespace();
    // 3. exec /init —— PID 1
    if (execute_command)
        run_init_process(execute_command);
    run_init_process("/init");          // ← user space 開始
    panic("No init found.");
}`,
    },
    processes: [
      { pid: '0', name: 'swapper/0 (idle)', state: 'R', notes: 'kernel idle thread' },
      { pid: '1', name: 'init (kernel_init)', state: 'R', notes: 'about to exec /init' },
      { pid: '2', name: 'kthreadd', state: 'S', notes: 'kernel thread spawner' },
      { pid: '—', name: 'ksoftirqd/0..N', state: 'S', notes: '每個 CPU 一個' },
    ],
    dmesg: [
      '[    0.000000] Booting Linux on physical CPU 0x0000000000 [0x412fd050]',
      '[    0.000000] Linux version 6.1.43-android14-11-g0a1b2c3 (build@android-build)',
      '[    0.000000] Machine model: Google Pixel 8',
      '[    0.000000] Kernel command line: androidboot.slot_suffix=_a androidboot.verifiedbootstate=green androidboot.veritymode=enforcing',
      '[    0.123456] Memory: 8048MB available',
      '[    0.234567] SMP: Total of 8 processors activated',
      '[    0.345678] Brought up 8 CPUs',
      '[    0.456789] device-mapper: verity: dm-0: using sha256, salt=…',
      '[    0.567890] EXT4-fs (dm-1): mounted filesystem with ordered data mode',
      '[    0.678901] Run /init as init process',
    ],
  },
  {
    id: 'init',
    t0: 6800, t1: 9400,
    label: 'Init',
    short: 'PID 1',
    title: 'init (PID 1) — first & second stage',
    one_liner: '解析 init.rc → 掛載 partition → 啟動 ueventd / logd / servicemanager / zygote',
    summary: [
      'First stage init (在 ramdisk 中): 掛載 /dev, /proc, /sys，載入 SELinux policy 進入 enforcing mode。',
      'Switch root: 將 / 從 ramdisk 切換到真正的 system partition (透過 dm-verity 保護)。',
      'Second stage init: 解析 /system/etc/init/*.rc 與 /vendor/etc/init/*.rc，建構 action / service triggers。',
      'init.rc 是 Android 自訂的宣告式語言 (不是 shell): on <trigger> 段落定義動作，service 段落定義 daemon。',
      '依序觸發 on early-init → on init → on late-init → on boot → on property:sys.boot_completed=1。',
      '啟動關鍵 daemon: ueventd (devfs)、logd、servicemanager (binder /dev/binder)、hwservicemanager、vold、zygote、surfaceflinger。',
      'SELinux: 每個 service 在 .te 檔定義 domain (例如 zygote → u:r:zygote:s0)，違反 policy 會被 audit。',
    ],
    code: {
      lang: 'rc',
      title: 'system/core/rootdir/init.rc — 關鍵段落',
      body: `# /system/etc/init/hw/init.rc

on early-init
    # SELinux 已在 first stage 進入 enforcing
    mkdir /mnt/sdcard 0700 root system
    start ueventd

on init
    sysclktz 0
    # 建立 cgroup
    mount cgroup none /dev/cpuctl cpu
    # zygote socket
    chown root system /dev/cpuctl/tasks
    write /proc/sys/kernel/sched_child_runs_first 0

on late-init
    trigger early-fs
    trigger fs                 # vold 掛載 /data
    trigger post-fs
    trigger post-fs-data       # 解密 /data (FBE — File-Based Encryption)
    trigger zygote-start
    trigger boot

on zygote-start && property:ro.crypto.state=encrypted && \\
   property:ro.crypto.type=file
    start statsd
    start netd
    start zygote               # ← 關鍵
    start zygote_secondary

on boot
    ifup lo
    hostname localhost
    domainname localdomain

# ─── Zygote service definition ───
service zygote /system/bin/app_process64 -Xzygote /system/bin \\
    --zygote --start-system-server --socket-name=zygote
    class main
    priority -20
    user root
    group root readproc reserved_disk
    socket zygote stream 660 root system
    socket usap_pool_primary stream 660 root system
    onrestart write /sys/power/state on
    onrestart restart audioserver
    onrestart restart cameraserver
    onrestart restart media
    onrestart restart netd
    onrestart restart wificond
    task_profiles ProcessCapacityHigh MaxPerformance
    critical window=240 limit=4`,
    },
    processes: [
      { pid: '1',   name: '/system/bin/init',           state: 'S', notes: 'second stage' },
      { pid: '342', name: 'ueventd',                    state: 'S', notes: '/dev nodes' },
      { pid: '401', name: 'logd',                       state: 'S', notes: 'logger socket' },
      { pid: '405', name: 'servicemanager',             state: 'S', notes: 'binder context' },
      { pid: '406', name: 'hwservicemanager',           state: 'S', notes: 'HIDL' },
      { pid: '410', name: 'vold',                       state: 'S', notes: 'mount /data' },
      { pid: '442', name: 'surfaceflinger',             state: 'S', notes: 'SELinux: u:r:surfaceflinger:s0' },
      { pid: '450', name: 'app_process64 --zygote',     state: 'S', notes: 'about to fork system_server' },
    ],
    dmesg: [
      '[    0.901234] init: init first stage started!',
      '[    0.912345] init: Loading SELinux policy',
      '[    1.023456] audit: type=1403 audit(…): policy loaded auditdeny=… enforcing=1',
      '[    1.134567] init: [libfs_mgr] Switching root to "/system"',
      '[    1.245678] init: init second stage started!',
      '[    1.356789] init: Parsing file /system/etc/init/hw/init.rc',
      '[    1.467890] init: starting service \'ueventd\'…',
      '[    1.578901] init: starting service \'logd\'…',
      '[    1.689012] init: starting service \'servicemanager\'…',
      '[    1.890123] init: processing action (zygote-start)',
      '[    2.001234] init: starting service \'zygote\'…',
    ],
  },
  {
    id: 'zygote',
    t0: 9400, t1: 12000,
    label: 'Zygote',
    short: 'app_process',
    title: 'Zygote → System Server',
    one_liner: '預載 framework class & resource → fork system_server → 等待 socket 上的 fork request',
    summary: [
      'Zygote 是 Android app 的「卵」: 由 init 啟動 app_process64 --zygote --start-system-server。',
      'ZygoteInit.main() 啟動 ART runtime → preload classes (BOOTCLASSPATH 共 ~3000+ class) → preload resources → preload OpenGL → preload shared libraries。',
      '預載完成後，呼叫 forkSystemServer() — 第一個 fork 出來的子進程就是 system_server。',
      '之後 Zygote 進入 ZygoteServer.runSelectLoop()，listen 在 /dev/socket/zygote，等待 ActivityManager 透過 socket 要求 fork app process。',
      '為什麼 fork 不 exec？COW (Copy-on-Write) 共享預載的 class data，每個 app 啟動時記憶體足跡更小、啟動更快。',
      'USAP (Unspecialized App Process) pool: Android 10+ 預先 fork 一些「半成品」app process 在 pool 中，加速冷啟動。',
    ],
    code: {
      lang: 'java',
      title: 'frameworks/base/core/java/com/android/internal/os/ZygoteInit.java',
      body: `public static void main(String argv[]) {
    ZygoteServer zygoteServer = null;
    try {
        // 1. 一些初始化 (security、Trace)
        RuntimeInit.preForkInit();
        ZygoteHooks.startZygoteNoThreadCreation();

        // 2. 預載 → COW 的本錢
        preload(bootTimingsTraceLog);
        //   ├─ preloadClasses()      讀 /system/etc/preloaded-classes
        //   ├─ preloadResources()
        //   ├─ preloadOpenGL()
        //   └─ preloadSharedLibraries()  libandroid_runtime, libcompiler_rt …

        // 3. GC 一次，凍結 heap → fork 出去的 child 共享乾淨 heap
        gcAndFinalize();

        // 4. 開 zygote socket
        zygoteServer = new ZygoteServer(isPrimaryZygote);

        // 5. fork system_server
        if (startSystemServer) {
            Runnable r = forkSystemServer(abiList, socketName, zygoteServer);
            if (r != null) {
                r.run();   // ← child 會走進這裡 (system_server 主執行緒)
                return;
            }
        }

        // 6. parent (Zygote) 進入 fork 迴圈
        caller = zygoteServer.runSelectLoop(abiList);
    } finally {
        if (zygoteServer != null) zygoteServer.closeServerSocket();
    }
    if (caller != null) caller.run();
}

private static Runnable forkSystemServer(...) {
    int pid = Zygote.forkSystemServer(
        /* uid */ 1000,            // AID_SYSTEM
        /* gid */ 1000,
        /* gids */ new int[]{1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1018, 1021, 1023, 1024, 1032, 1065, 3001, 3002, 3003, 3006, 3007, 3009, 3010},
        /* runtimeFlags */ runtimeFlags,
        /* rlimits */ null,
        /* permittedCapabilities */ capabilities,
        /* effectiveCapabilities */ capabilities);
    if (pid == 0) {
        // child = system_server
        return handleSystemServerProcess(parsedArgs);
    }
    return null;
}`,
    },
    processes: [
      { pid: '450', name: 'zygote64 (app_process64)',  state: 'S', notes: 'listen /dev/socket/zygote' },
      { pid: '451', name: 'zygote (32-bit secondary)', state: 'S', notes: '32-bit ABI fork' },
      { pid: '512', name: 'system_server',             state: 'R', notes: 'forked from zygote, uid=1000' },
      { pid: '610', name: 'usap64 (pool)',             state: 'S', notes: 'Unspecialized App Process' },
      { pid: '611', name: 'usap64 (pool)',             state: 'S', notes: 'Unspecialized App Process' },
    ],
    dmesg: [
      '[    2.123456] zygote: ZygoteInit.main() entering',
      '[    2.456789] zygote: preloadClasses: 3128 classes loaded in 1.2s',
      '[    2.567890] zygote: preloadResources: framework-res.apk',
      '[    2.678901] zygote: preloadSharedLibraries: libandroid_runtime.so, libcompiler_rt.so',
      '[    2.789012] zygote: GC freed 12MB, heap committed 24MB',
      '[    2.890123] zygote: forkSystemServer: pid=512',
      '[    2.901234] zygote: ZygoteServer.runSelectLoop on /dev/socket/zygote',
    ],
  },
  {
    id: 'systemserver',
    t0: 12000, t1: 14600,
    label: 'System Server',
    short: 'services',
    title: 'System Server → Boot Complete',
    one_liner: '在單一 process 中啟動 ~100+ 系統服務 (ActivityManager、PackageManager、WindowManager…)，最後送出 BOOT_COMPLETED',
    summary: [
      'system_server 是 Android framework 的心臟: 一個 process 裡跑著所有核心系統服務。',
      'SystemServer.main() → run() 分三波啟動服務：',
      '  • startBootstrapServices() — ActivityManager, PowerManager, PackageManager, UserManager, DisplayManager …',
      '  • startCoreServices() — BatteryService, UsageStatsService, WebViewUpdateService …',
      '  • startOtherServices() — WindowManager, InputManager, NetworkManagement, NotificationManager, AudioService, TelephonyRegistry, BluetoothService, WallpaperManagerService, LocationManager, Launcher 啟動 …',
      '每個 service 透過 ServiceManager.addService("name", binder) 註冊到 servicemanager (binder context manager)，App 端用 getSystemService() 取得 IBinder proxy。',
      'PackageManagerService 掃描 /system/app, /system/priv-app, /vendor/app, /data/app 建立 package DB (packages.xml)。',
      '當 ActivityManagerService.systemReady() 完成 → 廣播 ACTION_BOOT_COMPLETED → setprop sys.boot_completed=1。',
      'init 監聽到 sys.boot_completed=1 → trigger on property:sys.boot_completed=1 → 啟動 bootanim 結束、Launcher (com.android.launcher3) 被 ActivityManager 啟動為 Home Activity。',
    ],
    code: {
      lang: 'java',
      title: 'frameworks/base/services/java/com/android/server/SystemServer.java',
      body: `public final class SystemServer implements Dumpable {
    public static void main(String[] args) {
        new SystemServer().run();
    }

    private void run() {
        // 確保 system_server 不會被 OOM killer 殺掉
        Process.setCanSelfBackground(false);
        Looper.prepareMainLooper();
        Looper.getMainLooper().setSlowLogThresholdMs(...);

        // 載入 libandroid_servers.so (native 部分)
        System.loadLibrary("android_servers");

        // 建立 system context
        createSystemContext();

        // 三波 service 啟動
        try {
            t.traceBegin("StartServices");
            startBootstrapServices(t);   // AMS, PMS, PowerMS, DisplayMS …
            startCoreServices(t);        // BatteryService, UsageStats …
            startOtherServices(t);       // WMS, IMS, NetworkMS, …, Launcher
        } catch (Throwable ex) {
            Slog.e("System", "******* FATAL *******", ex);
            throw ex;
        } finally {
            t.traceEnd();
        }

        // 進入 Looper — system_server 主執行緒從此處理 binder/handler msg
        Looper.loop();
        throw new RuntimeException("Main thread loop unexpectedly exited");
    }

    private void startBootstrapServices(TimingsTraceAndSlog t) {
        // ATMS / AMS
        ActivityTaskManagerService atm = mSystemServiceManager
                .startService(ActivityTaskManagerService.Lifecycle.class)
                .getService();
        mActivityManagerService = ActivityManagerService.Lifecycle
                .startService(mSystemServiceManager, atm);

        // 註冊到 servicemanager (binder)
        ServiceManager.addService(Context.ACTIVITY_SERVICE,
                mActivityManagerService, /* allowIsolated */ true,
                DUMP_FLAG_PRIORITY_CRITICAL | DUMP_FLAG_PROTO);

        // PackageManagerService — 掃描所有 APK
        mPackageManagerService = PackageManagerService.main(
                mSystemContext, installer,
                domainVerificationService,
                mOnlyCore);
        ServiceManager.addService("package", mPackageManagerService);
        // …約 30 個 bootstrap services
    }
}

// AMS.systemReady() 最後階段
public void systemReady(final Runnable goingCallback) {
    // …大量初始化…
    mAtmInternal.startHomeOnAllDisplays(currentUserId, "systemReady");
    // 廣播 BOOT_COMPLETED
    final Intent bootIntent = new Intent(Intent.ACTION_BOOT_COMPLETED);
    broadcastIntentLocked(...bootIntent...);
    SystemProperties.set("sys.boot_completed", "1");   // ← init 監聽
}`,
    },
    processes: [
      { pid: '512',  name: 'system_server',                state: 'R', notes: '~100+ services in one PID' },
      { pid: '450',  name: 'zygote64',                     state: 'S', notes: 'idle, waiting fork req' },
      { pid: '442',  name: 'surfaceflinger',               state: 'R', notes: 'composing first frame' },
      { pid: '720',  name: 'com.android.systemui',         state: 'R', notes: 'forked from zygote' },
      { pid: '850',  name: 'com.android.launcher3',        state: 'R', notes: 'Home Activity (待會啟動)' },
      { pid: '405',  name: 'servicemanager',               state: 'S', notes: 'binder context manager' },
    ],
    dmesg: [
      '[    3.012345] SystemServer: Entered the Android system server!',
      '[    3.123456] SystemServer: StartServices',
      '[    3.234567] SystemServer: StartActivityManager',
      '[    3.345678] SystemServer: StartPackageManagerService',
      '[    3.890123] PackageManager: Scanning /system/priv-app … 142 packages',
      '[    4.012345] SystemServer: StartWindowManagerService',
      '[    4.234567] SystemServer: StartInputManagerService',
      '[    4.456789] SystemServer: Making services ready',
      '[    4.567890] ActivityManager: System now ready',
      '[    4.678901] ActivityManager: Sending ACTION_BOOT_COMPLETED to all users',
      '[    4.789012] init: processing action (sys.boot_completed=1)',
      '[    4.890123] ActivityManager: Start proc com.android.launcher3 for activity {…/.Launcher}',
    ],
  },
];

// expose to other scripts
window.STAGES = STAGES;
