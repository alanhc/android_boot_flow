// DetailPanel.jsx — tabbed view: description / code / processes / dmesg

function DetailPanel({ stage, idx, total }) {
  const [tab, setTab] = React.useState('desc');
  React.useEffect(() => { setTab('desc'); }, [stage.id]);

  const accent = window.STAGE_COLORS[stage.id];

  const tabs = [
    ['desc', 'Description'],
    ['code', 'Code'],
    ['proc', `Processes (${stage.processes.length})`],
    ['log',  `dmesg (${stage.dmesg.length})`],
  ];

  return (
    <div style={{
      background: '#0f1419', borderRadius: 14,
      border: '1px solid #1f2933',
      display: 'flex', flexDirection: 'column',
      minHeight: 0, height: '100%',
    }}>
      {/* header */}
      <div style={{ padding: '20px 24px 0' }}>
        <div style={{
          fontSize: 10, color: accent, letterSpacing: 2,
          fontFamily: 'ui-monospace, monospace', fontWeight: 600,
        }}>
          STAGE {String(idx+1).padStart(2,'0')} / {String(total).padStart(2,'0')} · {stage.short.toUpperCase()}
        </div>
        <div style={{
          fontSize: 22, color: '#f3f4f6', fontWeight: 600,
          marginTop: 6, letterSpacing: -.3,
        }}>{stage.title}</div>
        <div style={{
          fontSize: 13, color: '#9ca3af', marginTop: 6,
          lineHeight: 1.5, textWrap: 'pretty',
        }}>{stage.one_liner}</div>
      </div>

      {/* tabs */}
      <div style={{
        display: 'flex', gap: 0, padding: '16px 24px 0',
        borderBottom: '1px solid #1f2933',
      }}>
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            padding: '8px 14px',
            fontSize: 12, color: tab === id ? '#f3f4f6' : '#6b7280',
            fontWeight: tab === id ? 600 : 400,
            borderBottom: tab === id ? `2px solid ${accent}` : '2px solid transparent',
            marginBottom: -1,
            fontFamily: 'inherit',
          }}>{label}</button>
        ))}
      </div>

      {/* content */}
      <div style={{
        flex: 1, overflow: 'auto', padding: '20px 24px 24px',
        minHeight: 0,
      }}>
        {tab === 'desc' && <DescTab stage={stage} accent={accent} />}
        {tab === 'code' && <CodeTab stage={stage} accent={accent} />}
        {tab === 'proc' && <ProcTab stage={stage} accent={accent} />}
        {tab === 'log'  && <LogTab  stage={stage} accent={accent} />}
      </div>
    </div>
  );
}

function DescTab({ stage, accent }) {
  return (
    <div>
      {stage.summary.map((p, i) => (
        <div key={i} style={{
          display: 'flex', gap: 12, marginBottom: 12,
        }}>
          <div style={{
            flexShrink: 0, marginTop: 6,
            width: 5, height: 5, borderRadius: 5, background: accent,
          }} />
          <div style={{
            color: '#d1d5db', fontSize: 13.5, lineHeight: 1.65,
            textWrap: 'pretty', flex: 1,
          }}>{p}</div>
        </div>
      ))}
    </div>
  );
}

function CodeTab({ stage, accent }) {
  return (
    <div>
      <div style={{
        fontSize: 11, color: '#6b7280', marginBottom: 10,
        fontFamily: 'ui-monospace, monospace',
      }}>
        <span style={{ color: accent }}>▸</span> {stage.code.title}
      </div>
      <pre style={{
        background: '#0a0e13', border: '1px solid #1a2230',
        borderRadius: 8, padding: '14px 16px',
        margin: 0, fontSize: 12, lineHeight: 1.6,
        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
        color: '#c7d0d8', overflow: 'auto',
      }}>
        <code dangerouslySetInnerHTML={{ __html: highlight(stage.code.body, stage.code.lang) }} />
      </pre>
    </div>
  );
}

function highlight(src, lang) {
  // very small syntax highlighter
  const esc = (s) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let s = esc(src);
  // comments
  s = s.replace(/(\/\/[^\n]*)/g, '<span style="color:#6b7280">$1</span>');
  s = s.replace(/(#[^\n]*)/g, '<span style="color:#6b7280">$1</span>');
  // strings
  s = s.replace(/("[^"]*")/g, '<span style="color:#a5d6a7">$1</span>');
  // numbers / hex
  s = s.replace(/\b(0x[0-9a-fA-F_]+|\d+)\b/g, '<span style="color:#fbbf24">$1</span>');
  // keywords
  const kw = ['void','int','if','else','return','struct','char','unsigned','const','static','public','private','final','class','new','try','catch','finally','throw','throws','this','null','true','false','for','while','break','continue','switch','case','default','import','package','asmlinkage','__visible','__init','__ref','on','service','start','trigger','mkdir','mount','write','chown'];
  const kwRe = new RegExp('\\b(' + kw.join('|') + ')\\b', 'g');
  s = s.replace(kwRe, '<span style="color:#c084fc">$1</span>');
  // function calls (foo()
  s = s.replace(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g, '<span style="color:#7dd3fc">$1</span>(');
  return s;
}

function ProcTab({ stage, accent }) {
  return (
    <div>
      <div style={{
        display: 'grid',
        gridTemplateColumns: '60px 1fr 60px 1.2fr',
        gap: '6px 12px',
        fontSize: 11, color: '#6b7280',
        fontFamily: 'ui-monospace, monospace',
        paddingBottom: 8, borderBottom: '1px solid #1f2933',
        marginBottom: 8, letterSpacing: 1,
      }}>
        <div>PID</div>
        <div>NAME</div>
        <div>STATE</div>
        <div>NOTES</div>
      </div>
      {stage.processes.map((p, i) => (
        <div key={i} style={{
          display: 'grid',
          gridTemplateColumns: '60px 1fr 60px 1.2fr',
          gap: '6px 12px',
          fontSize: 12.5, padding: '8px 0',
          borderBottom: '1px solid #131820',
          fontFamily: 'ui-monospace, monospace',
        }}>
          <div style={{ color: accent, fontWeight: 600 }}>{p.pid}</div>
          <div style={{ color: '#e5e7eb' }}>{p.name}</div>
          <div style={{
            color: p.state === 'R' ? '#3ddc84' : p.state === 'S' ? '#9ca3af' : '#fbbf24',
          }}>{p.state}</div>
          <div style={{ color: '#9ca3af' }}>{p.notes}</div>
        </div>
      ))}
    </div>
  );
}

function LogTab({ stage, accent }) {
  return (
    <pre style={{
      background: '#0a0e13', border: '1px solid #1a2230',
      borderRadius: 8, padding: '14px 16px',
      margin: 0, fontSize: 12, lineHeight: 1.7,
      fontFamily: 'ui-monospace, monospace',
      color: '#c0c0c0', overflow: 'auto',
      whiteSpace: 'pre-wrap',
    }}>
      {stage.dmesg.map((l, i) => {
        let color = '#c0c0c0';
        if (l.includes('verity') || l.includes('GREEN') || l.includes('OK')) color = '#3ddc84';
        else if (l.includes('SELinux') || l.includes('audit') || l.includes('enforcing')) color = '#fbbf24';
        else if (l.includes('zygote') || l.includes('Zygote')) color = '#fb923c';
        else if (l.includes('init:')) color = '#a78bfa';
        else if (l.includes('PMIC') || l.includes('SoC') || l.includes('CPU')) color = '#60a5fa';
        else if (l.includes('FAIL') || l.includes('panic') || l.includes('FATAL')) color = '#ff5252';
        return <div key={i} style={{ color }}>{l}</div>;
      })}
    </pre>
  );
}

window.DetailPanel = DetailPanel;
