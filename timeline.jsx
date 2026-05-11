// Timeline.jsx — horizontal stage timeline with scrubber

const STAGE_COLORS = {
  power:        '#6b7280',
  bootrom:      '#a78bfa',
  bootloader:   '#60a5fa',
  kernel:       '#34d399',
  init:         '#fbbf24',
  zygote:       '#fb923c',
  systemserver: '#f472b6',
};

function Timeline({ stages, currentMs, totalMs, isPlaying, onScrub, onTogglePlay, onJumpStage, activeIdx }) {
  const trackRef = React.useRef(null);
  const [drag, setDrag] = React.useState(false);

  const pct = (currentMs / totalMs) * 100;

  const scrubTo = (clientX) => {
    const rect = trackRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    onScrub((x / rect.width) * totalMs);
  };

  React.useEffect(() => {
    if (!drag) return;
    const move = (e) => scrubTo(e.clientX);
    const up = () => setDrag(false);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [drag]);

  return (
    <div style={{
      background: '#0f1419',
      borderRadius: 14,
      padding: '20px 24px 18px',
      border: '1px solid #1f2933',
    }}>
      {/* top row: play + time */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
        <button onClick={onTogglePlay} style={{
          width: 36, height: 36, borderRadius: 36,
          background: '#3ddc84', border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#0a1010', flexShrink: 0,
        }}>
          {isPlaying ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1"/>
              <rect x="14" y="5" width="4" height="14" rx="1"/>
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z"/>
            </svg>
          )}
        </button>
        <div style={{
          fontFamily: 'ui-monospace, "SF Mono", monospace',
          color: '#9ca3af', fontSize: 12,
          fontVariantNumeric: 'tabular-nums',
        }}>
          {(currentMs/1000).toFixed(2)}s / {(totalMs/1000).toFixed(2)}s
        </div>
        <div style={{ flex: 1 }} />
        <div style={{
          fontSize: 11, color: '#9ca3af',
          fontFamily: 'ui-monospace, monospace', letterSpacing: 1,
        }}>
          STAGE {activeIdx + 1}/{stages.length} · {stages[activeIdx].label.toUpperCase()}
        </div>
      </div>

      {/* track */}
      <div
        ref={trackRef}
        onMouseDown={(e) => { setDrag(true); scrubTo(e.clientX); }}
        style={{
          position: 'relative',
          height: 64,
          background: '#0a0e13',
          borderRadius: 10,
          cursor: 'pointer',
          userSelect: 'none',
          border: '1px solid #1a2230',
        }}
      >
        {/* stage segments */}
        {stages.map((s, i) => {
          const left = (s.t0 / totalMs) * 100;
          const width = ((s.t1 - s.t0) / totalMs) * 100;
          const active = i === activeIdx;
          return (
            <div
              key={s.id}
              onClick={(e) => { e.stopPropagation(); onJumpStage(i); }}
              style={{
                position: 'absolute',
                left: `${left}%`, width: `${width}%`,
                top: 0, bottom: 0,
                borderLeft: i === 0 ? 'none' : '1px solid #1f2933',
                padding: '8px 10px',
                display: 'flex', flexDirection: 'column',
                justifyContent: 'space-between',
                background: active
                  ? `linear-gradient(180deg, ${STAGE_COLORS[s.id]}22 0%, transparent 100%)`
                  : 'transparent',
                cursor: 'pointer',
                transition: 'background .2s',
              }}
            >
              <div style={{
                fontSize: 9, fontFamily: 'ui-monospace, monospace',
                color: STAGE_COLORS[s.id], letterSpacing: 1, fontWeight: 600,
              }}>
                {String(i+1).padStart(2,'0')}
              </div>
              <div>
                <div style={{
                  fontSize: 11, color: active ? '#fff' : '#d1d5db',
                  fontWeight: active ? 600 : 500,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{s.label}</div>
                <div style={{
                  fontSize: 8.5, color: '#6b7280',
                  fontFamily: 'ui-monospace, monospace',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  marginTop: 1,
                }}>{s.short}</div>
              </div>
            </div>
          );
        })}
        {/* progress fill */}
        <div style={{
          position: 'absolute', top: 0, bottom: 0, left: 0,
          width: `${pct}%`,
          background: 'linear-gradient(90deg, rgba(61,220,132,.05) 0%, rgba(61,220,132,.18) 100%)',
          borderRight: '1px solid rgba(61,220,132,.6)',
          pointerEvents: 'none',
        }} />
        {/* playhead */}
        <div style={{
          position: 'absolute', top: -4, bottom: -4,
          left: `${pct}%`, width: 2,
          background: '#3ddc84',
          boxShadow: '0 0 12px rgba(61,220,132,.7)',
          pointerEvents: 'none',
        }}>
          <div style={{
            position: 'absolute', top: -7, left: -5,
            width: 12, height: 12, borderRadius: 12,
            background: '#3ddc84',
            boxShadow: '0 0 10px rgba(61,220,132,.9)',
          }} />
        </div>
      </div>

      {/* time axis */}
      <div style={{
        position: 'relative', height: 16, marginTop: 4,
      }}>
        {Array.from({length: 8}).map((_, i) => {
          const t = (i / 7) * totalMs;
          return (
            <div key={i} style={{
              position: 'absolute', left: `${(i/7)*100}%`,
              transform: 'translateX(-50%)',
              fontSize: 9, color: '#4b5563',
              fontFamily: 'ui-monospace, monospace',
            }}>
              {(t/1000).toFixed(1)}s
            </div>
          );
        })}
      </div>
    </div>
  );
}

window.Timeline = Timeline;
window.STAGE_COLORS = STAGE_COLORS;
