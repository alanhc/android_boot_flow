// Phone.jsx — Pixel-style phone with screen content driven by timeline t (0..1)

const PHONE_W = 280;
const PHONE_H = 580;

function Phone({ t, stageIdx, totalMs, currentMs }) {
  // Decide screen content from currentMs against stage windows
  // Phases visually:
  //  - 0–800ms       : pure black (Power)
  //  - 800–4200ms    : "fastboot" / OEM logo splash + tiny text (BootROM/Bootloader)
  //  - 4200–6800ms   : kernel log scroll (Linux)
  //  - 6800–9400ms   : init log scroll (init), Android bootanim begins fading in
  //  - 9400–12000ms  : Android logo + bouncing dots (zygote)
  //  - 12000–14600ms : SystemUI/Launcher reveal (system server → boot complete)

  let screen;
  if (currentMs < 800) {
    screen = <ScreenBlack />;
  } else if (currentMs < 4200) {
    screen = <ScreenOEM />;
  } else if (currentMs < 6800) {
    screen = <ScreenKernelLog progress={(currentMs - 4200) / (6800 - 4200)} />;
  } else if (currentMs < 9400) {
    screen = <ScreenInitLog progress={(currentMs - 6800) / (9400 - 6800)} />;
  } else if (currentMs < 12000) {
    screen = <ScreenBootAnim progress={(currentMs - 9400) / (12000 - 9400)} />;
  } else {
    screen = <ScreenLauncher progress={(currentMs - 12000) / (14600 - 12000)} />;
  }

  return (
    <div style={{
      width: PHONE_W, height: PHONE_H,
      borderRadius: 44, padding: 10,
      background: 'linear-gradient(160deg,#1a1a1c 0%,#0a0a0b 100%)',
      boxShadow: '0 30px 60px rgba(0,0,0,.55), 0 8px 18px rgba(0,0,0,.4), inset 0 0 0 1.5px #2a2a2d, inset 0 0 0 4px #0a0a0b',
      position: 'relative',
      flexShrink: 0,
    }}>
      {/* power button hint */}
      <div style={{
        position: 'absolute', right: -2, top: 110, width: 4, height: 60,
        background: '#2a2a2d', borderRadius: '0 2px 2px 0',
      }} />
      <div style={{
        position: 'absolute', right: -2, top: 180, width: 4, height: 36,
        background: '#2a2a2d', borderRadius: '0 2px 2px 0',
      }} />
      {/* screen */}
      <div style={{
        width: '100%', height: '100%', borderRadius: 36,
        overflow: 'hidden', position: 'relative',
        background: '#000',
      }}>
        {screen}
        {/* punch-hole camera */}
        <div style={{
          position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)',
          width: 12, height: 12, borderRadius: 12, background: '#000',
          boxShadow: 'inset 0 0 0 1px #1c1c1e',
          zIndex: 100,
        }} />
      </div>
    </div>
  );
}

// ── Screen 0: pure black ─────────────────────────────────────
function ScreenBlack() {
  return <div style={{ width: '100%', height: '100%', background: '#000' }} />;
}

// ── Screen 1: OEM / fastboot splash ──────────────────────────
function ScreenOEM() {
  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#000', color: '#e6e6e6',
      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
      fontSize: 9,
      padding: '60px 20px 20px',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
    }}>
      {/* OEM mark */}
      <div style={{
        marginTop: 80,
        width: 70, height: 70, borderRadius: '50%',
        border: '2px solid #3ddc84',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: '#3ddc84', fontWeight: 700, fontSize: 28,
        letterSpacing: -1,
      }}>G</div>
      <div style={{ marginTop: 22, color: '#888', fontSize: 8, letterSpacing: 2 }}>
        GOOGLE
      </div>
      <div style={{ flex: 1 }} />
      <div style={{
        color: '#3ddc84', fontSize: 7, letterSpacing: 1.5, opacity: .8,
      }}>
        VERIFIED BOOT • GREEN
      </div>
      <div style={{ color: '#555', fontSize: 7, marginTop: 4 }}>
        slot _a • dm-verity enforcing
      </div>
    </div>
  );
}

// ── Screen 2: kernel log scroll ──────────────────────────────
const KERNEL_LINES = [
  '[    0.000000] Booting Linux on physical CPU 0x0000000000',
  '[    0.000000] Linux version 6.1.43-android14',
  '[    0.000000] Machine: Google Pixel 8',
  '[    0.000000] Cmdline: androidboot.slot_suffix=_a',
  '[    0.000000]          androidboot.verifiedbootstate=green',
  '[    0.000000]          androidboot.veritymode=enforcing',
  '[    0.012] Memory: 8048MB available',
  '[    0.034] percpu: Embedded 30 pages/cpu',
  '[    0.056] CPU features: detected: ARMv8.2 LSE atomics',
  '[    0.089] SMP: Bringing up secondary CPUs ...',
  '[    0.123] CPU1: Booted secondary processor',
  '[    0.124] CPU2: Booted secondary processor',
  '[    0.125] CPU3: Booted secondary processor',
  '[    0.234] SMP: Total of 8 processors activated',
  '[    0.345] devtmpfs: initialized',
  '[    0.378] DMA: preallocated 256 KiB pool',
  '[    0.401] regulator-dummy: supplied by regulator',
  '[    0.456] dm-verity: using sha256, salt=7f3a..b21c',
  '[    0.478] dm-0: verity device created',
  '[    0.512] EXT4-fs (dm-1): mounted with ordered data',
  '[    0.534] selinux: policy loaded, enforcing=1',
  '[    0.589] Freeing unused kernel memory: 4096K',
  '[    0.612] Run /init as init process',
];
function ScreenKernelLog({ progress }) {
  const visible = Math.floor(progress * KERNEL_LINES.length) + 1;
  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#000', color: '#c0c0c0',
      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
      fontSize: 7.5, lineHeight: 1.35,
      padding: '40px 8px 8px',
      overflow: 'hidden',
    }}>
      {KERNEL_LINES.slice(0, visible).map((l, i) => (
        <div key={i} style={{
          color: l.includes('verity') ? '#3ddc84'
              : l.includes('selinux') ? '#ffb74d'
              : l.includes('panic') ? '#ff5252' : '#c0c0c0',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'clip',
        }}>{l}</div>
      ))}
      <span style={{
        display: 'inline-block', width: 6, height: 10,
        background: '#3ddc84', verticalAlign: 'middle',
        animation: 'blink 1s steps(2) infinite',
      }} />
    </div>
  );
}

// ── Screen 3: init log scroll (with subtle Android logo fade-in) ─────
const INIT_LINES = [
  '[    0.901] init: First stage init started',
  '[    0.945] init: Loading SELinux policy',
  '[    1.023] audit: policy loaded enforcing=1',
  '[    1.134] init: Switching root to /system',
  '[    1.245] init: Second stage init started',
  '[    1.301] init: Parsing init.rc files',
  '[    1.345] init:   /system/etc/init/hw/init.rc',
  '[    1.378] init:   /vendor/etc/init/init.<board>.rc',
  '[    1.412] init: action: on early-init',
  '[    1.456] init: starting service \'ueventd\'',
  '[    1.501] init: starting service \'logd\'',
  '[    1.578] init: starting service \'servicemanager\'',
  '[    1.601] init: starting service \'hwservicemanager\'',
  '[    1.645] init: action: on fs',
  '[    1.689] init: starting service \'vold\'',
  '[    1.734] vold: Mounting /data (FBE)',
  '[    1.789] init: action: on post-fs-data',
  '[    1.834] init: action: on zygote-start',
  '[    1.890] init: starting service \'zygote\'',
  '[    1.945] init: starting service \'zygote_secondary\'',
  '[    2.001] zygote: app_process64 --zygote',
];
function ScreenInitLog({ progress }) {
  const visible = Math.floor(progress * INIT_LINES.length) + 1;
  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#000', color: '#c0c0c0',
      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
      fontSize: 7.5, lineHeight: 1.35,
      padding: '40px 8px 8px',
      overflow: 'hidden',
      position: 'relative',
    }}>
      {INIT_LINES.slice(0, visible).map((l, i) => (
        <div key={i} style={{
          color: l.includes('zygote') ? '#3ddc84'
              : l.includes('SELinux') || l.includes('audit') ? '#ffb74d'
              : l.includes('vold') || l.includes('FBE') ? '#64b5f6'
              : '#c0c0c0',
          whiteSpace: 'nowrap',
        }}>{l}</div>
      ))}
      <span style={{
        display: 'inline-block', width: 6, height: 10,
        background: '#3ddc84', verticalAlign: 'middle',
        animation: 'blink 1s steps(2) infinite',
      }} />
    </div>
  );
}

// ── Screen 4: bootanim — Android logo + bouncing dots ────────
function ScreenBootAnim({ progress }) {
  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#000',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: 50,
    }}>
      {/* Android wordmark (drawn) */}
      <div style={{
        fontFamily: 'system-ui, sans-serif', fontWeight: 400,
        fontSize: 26, color: '#fff', letterSpacing: -.5,
        opacity: progress > .05 ? 1 : 0,
        transition: 'opacity .4s',
      }}>
        android
      </div>
      {/* bouncing dots */}
      <div style={{ display: 'flex', gap: 8 }}>
        {[0,1,2,3].map(i => (
          <div key={i} style={{
            width: 8, height: 8, borderRadius: 8,
            background: ['#3ddc84','#4285f4','#fbbc04','#ea4335'][i],
            animation: `bootdot 1.2s ${i*0.15}s ease-in-out infinite`,
          }} />
        ))}
      </div>
    </div>
  );
}

// ── Screen 5: Material You launcher reveal ────────────────────
function ScreenLauncher({ progress }) {
  // 0–.4 fade from black, .4–1 launcher full opacity
  const fade = Math.min(1, progress / 0.4);
  return (
    <div style={{
      width: '100%', height: '100%',
      background: 'linear-gradient(180deg,#cde8e1 0%,#a6d4c8 60%,#7bb6a6 100%)',
      position: 'relative',
      opacity: fade,
      fontFamily: 'system-ui, "Roboto", sans-serif',
    }}>
      {/* status bar */}
      <div style={{
        height: 28, padding: '0 14px',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
        color: '#0a201c', fontSize: 11, fontWeight: 500, paddingBottom: 4,
      }}>
        <span>9:30</span>
        <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <span style={{ width: 10, height: 8, background: '#0a201c', clipPath: 'polygon(0 100%, 100% 100%, 100% 0)' }} />
          <span style={{ width: 14, height: 7, border: '1px solid #0a201c', borderRadius: 1, position: 'relative' }}>
            <span style={{ position: 'absolute', inset: 1, background: '#0a201c', width: '70%' }} />
          </span>
        </span>
      </div>
      {/* big clock */}
      <div style={{
        marginTop: 24, padding: '0 16px',
        color: '#0a201c',
        fontSize: 56, fontWeight: 300, letterSpacing: -2, lineHeight: 1,
      }}>9:30</div>
      <div style={{ padding: '0 16px', color: '#0a201c', fontSize: 11, marginTop: 4 }}>
        Thu, May 7
      </div>

      {/* search pill */}
      <div style={{
        margin: '36px 16px 0',
        height: 40, borderRadius: 20,
        background: 'rgba(255,255,255,.55)',
        backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', padding: '0 14px',
        gap: 10, color: '#3a5a52', fontSize: 12,
      }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2"/>
          <path d="m20 20-3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
        Search
      </div>

      {/* app grid */}
      <div style={{
        position: 'absolute', bottom: 70, left: 0, right: 0,
        padding: '0 12px',
        display: 'grid',
        gridTemplateColumns: 'repeat(4,1fr)',
        gap: 14,
      }}>
        {[
          ['#4285f4','Phone','📞'],
          ['#34a853','Msg','💬'],
          ['#fbbc04','Camera','📷'],
          ['#ea4335','Clock','⏰'],
          ['#9c27b0','Photos','🖼'],
          ['#00bcd4','Maps','🗺'],
          ['#ff7043','Drive','📁'],
          ['#5e35b1','Play','▶'],
        ].map(([c,n,e],i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 12,
              background: c, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
              fontSize: 18,
              boxShadow: '0 2px 4px rgba(0,0,0,.15)',
            }}>{e}</div>
            <div style={{ fontSize: 8, color: '#0a201c' }}>{n}</div>
          </div>
        ))}
      </div>

      {/* dock */}
      <div style={{
        position: 'absolute', bottom: 18, left: 16, right: 16,
        height: 44, borderRadius: 22,
        background: 'rgba(255,255,255,.45)',
        backdropFilter: 'blur(8px)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-around',
        padding: '0 14px',
      }}>
        <span style={{ fontSize: 18 }}>📞</span>
        <span style={{ fontSize: 18 }}>💬</span>
        <span style={{ fontSize: 18 }}>🌐</span>
        <span style={{ fontSize: 18 }}>📷</span>
      </div>

      {/* gesture pill */}
      <div style={{
        position: 'absolute', bottom: 4, left: '50%',
        transform: 'translateX(-50%)',
        width: 100, height: 4, borderRadius: 4, background: '#0a201c',
      }} />
    </div>
  );
}

window.Phone = Phone;
