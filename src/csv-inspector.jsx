import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import Papa from 'papaparse';
import {
  Upload,
  Search,
  ArrowUp,
  ArrowDown,
  X,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';

const PAGE_SIZE = 50;

/**
 * The uploaded files have each row wrapped in outer double-quotes,
 * with internal quotes escaped as "". We strip the outer quotes and
 * unescape "" -> " before handing to PapaParse.
 */
function parseCsvText(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const cleaned = lines
    .map((l) => {
      if (l.length >= 2 && l[0] === '"' && l[l.length - 1] === '"') {
        return l.slice(1, -1).replace(/""/g, '"');
      }
      return l;
    })
    .join('\n');

  const result = Papa.parse(cleaned, { skipEmptyLines: true });
  if (!result.data?.length) return { columns: [], rows: [] };

  const headers = result.data[0];
  // Handle duplicate column names (typical of SELECT g.*, h.* JOINs)
  const seen = {};
  const columns = headers.map((h, i) => {
    const name = (h ?? '').toString().trim() || `col_${i}`;
    if (seen[name] != null) {
      seen[name] += 1;
      return `${name} (${seen[name]})`;
    }
    seen[name] = 1;
    return name;
  });

  const rows = result.data.slice(1).map((r) => {
    const obj = {};
    columns.forEach((c, i) => {
      obj[c] = r[i] ?? '';
    });
    return obj;
  });

  return { columns, rows };
}

function formatNumber(n) {
  return new Intl.NumberFormat('pt-BR').format(n);
}

export default function CsvInspector() {
  const [files, setFiles] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ col: null, dir: null });
  const [page, setPage] = useState(1);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  const handleFiles = useCallback((fileList) => {
    const csvs = Array.from(fileList).filter(
      (f) => f.name.toLowerCase().endsWith('.csv') || f.type === 'text/csv'
    );
    if (csvs.length === 0) return;

    const promises = csvs.map(
      (f) =>
        new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            try {
              const { columns, rows } = parseCsvText(e.target.result);
              resolve({ name: f.name, columns, rows });
            } catch (err) {
              resolve({ name: f.name, columns: [], rows: [], error: String(err) });
            }
          };
          reader.readAsText(f);
        })
    );

    Promise.all(promises).then((parsed) => {
      setFiles((prev) => {
        const firstNewIdx = prev.length;
        setActiveIdx(firstNewIdx);
        return [...prev, ...parsed];
      });
      setPage(1);
      setSearch('');
      setSort({ col: null, dir: null });
    });
  }, []);

  const onInputChange = (e) => {
    if (e.target.files) handleFiles(e.target.files);
    e.target.value = '';
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  };

  const active = files[activeIdx];

  const filteredSorted = useMemo(() => {
    if (!active) return [];
    let rows = active.rows;

    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter((r) =>
        active.columns.some((c) => String(r[c] ?? '').toLowerCase().includes(q))
      );
    }

    if (sort.col && sort.dir) {
      rows = [...rows].sort((a, b) => {
        const av = a[sort.col] ?? '';
        const bv = b[sort.col] ?? '';
        const an = Number(av);
        const bn = Number(bv);
        const bothNum =
          !Number.isNaN(an) && !Number.isNaN(bn) && av !== '' && bv !== '';
        const cmp = bothNum
          ? an - bn
          : String(av).localeCompare(String(bv), 'pt-BR', { numeric: true });
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [active, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages, page]);

  const toggleSort = (col) => {
    setSort((s) => {
      if (s.col !== col) return { col, dir: 'asc' };
      if (s.dir === 'asc') return { col, dir: 'desc' };
      return { col: null, dir: null };
    });
    setPage(1);
  };

  const closeFile = (idx, e) => {
    e.stopPropagation();
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setActiveIdx((cur) => {
      if (idx === cur) return Math.max(0, cur - 1);
      if (idx < cur) return cur - 1;
      return cur;
    });
  };

  return (
    <div className="csv-app">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Instrument+Serif:ital@0;1&family=IBM+Plex+Mono:wght@400;500&display=swap');

        :root {
          --bg: #f5f3ee;
          --surface: #ffffff;
          --surface-alt: #faf8f3;
          --border: #ddd8c8;
          --border-strong: #a39e8f;
          --ink: #1f1f1f;
          --ink-soft: #3a3a3a;
          --muted: #7a7567;
          --muted-soft: #a8a294;
          --accent: #0e6b62;
          --accent-soft: rgba(14, 107, 98, 0.10);
          --accent-strong: #0a544c;
          --row-hover: #f1ede2;
          --row-stripe: #fbf9f4;
        }

        * { box-sizing: border-box; }

        .csv-app {
          font-family: 'Instrument Sans', system-ui, sans-serif;
          color: var(--ink);
          background: var(--bg);
          min-height: 100vh;
          font-size: 14px;
          letter-spacing: -0.005em;
        }

        .topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 24px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }

        .brand {
          display: flex;
          align-items: baseline;
          gap: 10px;
        }
        .brand-mark {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 18px;
          color: var(--accent);
          font-weight: 500;
        }
        .brand-name {
          font-family: 'Instrument Serif', serif;
          font-style: italic;
          font-size: 22px;
          color: var(--ink);
        }
        .brand-sub {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          color: var(--muted);
          letter-spacing: 0.04em;
          text-transform: uppercase;
          margin-left: 4px;
        }

        .btn {
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 14px;
          border: 1px solid var(--border-strong);
          background: var(--surface);
          color: var(--ink);
          border-radius: 4px;
          cursor: pointer;
          transition: all 120ms ease;
          letter-spacing: -0.01em;
        }
        .btn:hover { background: var(--ink); color: var(--surface); border-color: var(--ink); }

        .btn-accent {
          background: var(--accent);
          color: var(--surface);
          border-color: var(--accent);
        }
        .btn-accent:hover {
          background: var(--accent-strong);
          border-color: var(--accent-strong);
          color: var(--surface);
        }

        .tabs {
          display: flex;
          gap: 0;
          padding: 0 16px;
          border-bottom: 1px solid var(--border);
          background: var(--surface-alt);
          overflow-x: auto;
          scrollbar-width: thin;
        }
        .tab {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--muted);
          border: none;
          background: transparent;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          margin-bottom: -1px;
          white-space: nowrap;
          transition: color 120ms ease, border-color 120ms ease;
        }
        .tab:hover { color: var(--ink-soft); }
        .tab.active {
          color: var(--accent);
          border-bottom-color: var(--accent);
          background: var(--surface);
        }
        .tab-name { max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
        .tab-close {
          display: inline-flex;
          padding: 2px;
          border-radius: 3px;
          opacity: 0.6;
        }
        .tab-close:hover { background: var(--row-hover); opacity: 1; }

        .toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 12px 24px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }

        .search {
          position: relative;
          flex: 1;
          max-width: 480px;
        }
        .search input {
          width: 100%;
          font-family: inherit;
          font-size: 13px;
          padding: 7px 12px 7px 32px;
          border: 1px solid var(--border-strong);
          border-radius: 4px;
          background: var(--surface);
          color: var(--ink);
          outline: none;
          transition: border-color 120ms ease, box-shadow 120ms ease;
        }
        .search input:focus {
          border-color: var(--accent);
          box-shadow: 0 0 0 3px var(--accent-soft);
        }
        .search-icon {
          position: absolute;
          left: 10px;
          top: 50%;
          transform: translateY(-50%);
          color: var(--muted);
          pointer-events: none;
        }

        .stats {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--muted);
          letter-spacing: 0.01em;
          white-space: nowrap;
        }
        .stats strong {
          color: var(--ink);
          font-weight: 500;
        }
        .stats .dot {
          margin: 0 8px;
          color: var(--muted-soft);
        }

        .table-wrap {
          background: var(--surface);
          margin: 0;
          overflow: auto;
          height: calc(100vh - 200px);
          border-bottom: 1px solid var(--border);
        }
        .table-wrap.no-tabs { height: calc(100vh - 156px); }

        table {
          border-collapse: separate;
          border-spacing: 0;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
        }

        thead th {
          position: sticky;
          top: 0;
          background: var(--surface-alt);
          color: var(--ink-soft);
          font-weight: 500;
          text-align: left;
          padding: 9px 14px;
          border-bottom: 1px solid var(--border-strong);
          border-right: 1px solid var(--border);
          white-space: nowrap;
          cursor: pointer;
          user-select: none;
          z-index: 1;
          font-size: 11px;
          text-transform: lowercase;
          letter-spacing: 0.02em;
        }
        thead th:last-child { border-right: none; }
        thead th:hover { background: #f0ecdf; color: var(--ink); }
        thead th.sorted { color: var(--accent); background: #f0ecdf; }
        .th-inner { display: inline-flex; align-items: center; gap: 6px; }
        .th-sort-icon { opacity: 0.85; }

        tbody td {
          padding: 8px 14px;
          border-bottom: 1px solid var(--border);
          border-right: 1px solid var(--border);
          color: var(--ink-soft);
          white-space: nowrap;
          max-width: 360px;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        tbody td:last-child { border-right: none; }
        tbody tr:nth-child(even) { background: var(--row-stripe); }
        tbody tr:hover { background: var(--row-hover); }
        tbody tr:hover td { color: var(--ink); }

        .empty-cell { color: var(--muted-soft); }

        .footer {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 12px 24px;
          background: var(--surface);
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--muted);
        }
        .page-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border: 1px solid var(--border-strong);
          background: var(--surface);
          color: var(--ink);
          border-radius: 4px;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .page-btn:hover:not(:disabled) {
          background: var(--ink);
          color: var(--surface);
          border-color: var(--ink);
        }
        .page-btn:disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }
        .page-info { padding: 0 6px; min-width: 80px; text-align: center; }
        .page-info strong { color: var(--ink); font-weight: 500; }

        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: calc(100vh - 80px);
          padding: 40px;
        }
        .dropzone {
          width: 100%;
          max-width: 520px;
          padding: 56px 32px;
          border: 2px dashed var(--border-strong);
          border-radius: 8px;
          text-align: center;
          background: var(--surface);
          cursor: pointer;
          transition: all 160ms ease;
        }
        .dropzone:hover, .dropzone.over {
          border-color: var(--accent);
          background: var(--accent-soft);
        }
        .dropzone.over { transform: scale(1.01); }
        .dz-icon {
          display: inline-flex;
          padding: 14px;
          border-radius: 50%;
          background: var(--accent-soft);
          color: var(--accent);
          margin-bottom: 16px;
        }
        .dz-title {
          font-family: 'Instrument Serif', serif;
          font-size: 22px;
          color: var(--ink);
          margin-bottom: 6px;
        }
        .dz-sub {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 12px;
          color: var(--muted);
          letter-spacing: 0.02em;
        }
        .dz-hint {
          margin-top: 24px;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          color: var(--muted-soft);
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        input[type="file"] { display: none; }
      `}</style>

      <div className="topbar">
        <div className="brand">
          <span className="brand-mark">⌗</span>
          <span className="brand-name">csv inspector</span>
          <span className="brand-sub">v1</span>
        </div>
        <button className="btn btn-accent" onClick={() => inputRef.current?.click()}>
          <Plus size={14} strokeWidth={2.2} />
          abrir csv
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          onChange={onInputChange}
        />
      </div>

      {files.length > 0 && (
        <div className="tabs">
          {files.map((f, i) => (
            <button
              key={i}
              className={`tab ${i === activeIdx ? 'active' : ''}`}
              onClick={() => {
                setActiveIdx(i);
                setPage(1);
                setSearch('');
                setSort({ col: null, dir: null });
              }}
              title={f.name}
            >
              <span className="tab-name">{f.name}</span>
              <span
                className="tab-close"
                onClick={(e) => closeFile(i, e)}
                role="button"
                aria-label="fechar"
              >
                <X size={12} strokeWidth={2.2} />
              </span>
            </button>
          ))}
        </div>
      )}

      {!active && (
        <div
          className="empty-state"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <div
            className={`dropzone ${dragOver ? 'over' : ''}`}
            onClick={() => inputRef.current?.click()}
          >
            <div className="dz-icon">
              <Upload size={26} strokeWidth={1.8} />
            </div>
            <div className="dz-title">arraste seus arquivos csv</div>
            <div className="dz-sub">ou clique para selecionar</div>
            <div className="dz-hint">múltiplos arquivos suportados</div>
          </div>
        </div>
      )}

      {active && (
        <>
          <div className="toolbar">
            <div className="search">
              <Search size={14} className="search-icon" strokeWidth={2} />
              <input
                type="text"
                placeholder="filtrar linhas..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="stats">
              <strong>{formatNumber(filteredSorted.length)}</strong> de{' '}
              <strong>{formatNumber(active.rows.length)}</strong> linhas
              <span className="dot">·</span>
              <strong>{active.columns.length}</strong> colunas
            </div>
          </div>

          <div className={`table-wrap ${files.length === 0 ? 'no-tabs' : ''}`}>
            <table>
              <thead>
                <tr>
                  {active.columns.map((c) => {
                    const isSorted = sort.col === c;
                    return (
                      <th
                        key={c}
                        className={isSorted ? 'sorted' : ''}
                        onClick={() => toggleSort(c)}
                        title={`ordenar por ${c}`}
                      >
                        <span className="th-inner">
                          {c}
                          {isSorted && sort.dir === 'asc' && (
                            <ArrowUp size={11} strokeWidth={2.4} className="th-sort-icon" />
                          )}
                          {isSorted && sort.dir === 'desc' && (
                            <ArrowDown size={11} strokeWidth={2.4} className="th-sort-icon" />
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, i) => (
                  <tr key={(safePage - 1) * PAGE_SIZE + i}>
                    {active.columns.map((c) => {
                      const v = r[c];
                      const empty = v === '' || v == null;
                      return (
                        <td key={c} title={empty ? '' : String(v)}>
                          {empty ? <span className="empty-cell">—</span> : String(v)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {pageRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={active.columns.length}
                      style={{ textAlign: 'center', padding: '32px', color: 'var(--muted)' }}
                    >
                      nenhuma linha encontrada
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="footer">
            <button
              className="page-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              aria-label="página anterior"
            >
              <ChevronLeft size={14} strokeWidth={2.2} />
            </button>
            <span className="page-info">
              <strong>{safePage}</strong> / {totalPages}
            </span>
            <button
              className="page-btn"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              aria-label="próxima página"
            >
              <ChevronRight size={14} strokeWidth={2.2} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
