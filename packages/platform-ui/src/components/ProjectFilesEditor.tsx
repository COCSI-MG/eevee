'use client';
import { useState, type ReactNode } from 'react';

export interface ProjectFilesEditorProps {
  files: Record<string, string>;
  onChange(files: Record<string, string>): void;
  readOnly?: boolean;
  renderEditor?(props: { path: string; value: string; onChange(value: string): void }): ReactNode;
}

/** A file list and one source editor; serialized storage never appears in the form. */
export function ProjectFilesEditor({ files, onChange, readOnly = false, renderEditor }: ProjectFilesEditorProps) {
  const [selected, setSelected] = useState('');
  const [newPath, setNewPath] = useState('');
  const [error, setError] = useState('');
  const names = Object.keys(files);
  const active = Object.hasOwn(files, selected) ? selected : names[0] ?? '';
  function add() {
    const name = newPath.trim();
    if (!name || name.length > 240 || /[\\\x00-\x1f:]/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..') || Object.hasOwn(files, name) || names.some(path => path.startsWith(name + '/') || name.startsWith(path + '/'))) {
      setError('Informe um caminho de arquivo válido que ainda não exista.'); return;
    }
    if (names.length >= 100) { setError('O projeto pode ter até 100 arquivos.'); return; }
    onChange({ ...files, [name]: '' }); setSelected(name); setNewPath(''); setError('');
  }
  function update(value: string) { onChange({ ...files, [active]: value }); }
  return <div className="ep-ui-project-files">
    <div className="ep-ui-project-files-list" aria-label="Arquivos do projeto">
      {names.map(name => <button type="button" key={name} aria-pressed={name === active} onClick={() => setSelected(name)}>{name}</button>)}
      {!readOnly && <div className="ep-ui-project-file-add">
        <label>Novo arquivo<input value={newPath} placeholder="src/app.ts" onChange={event => setNewPath(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /></label>
        <button type="button" onClick={add}>Adicionar arquivo</button>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="ep-ui-project-file-content">
      <div className="ep-ui-project-file-heading"><strong>{active}</strong>{!readOnly && names.length > 1 && <button type="button" onClick={() => { const next = { ...files }; delete next[active]; onChange(next); }}>Remover arquivo</button>}</div>
      {active && (renderEditor ? renderEditor({ path: active, value: files[active] ?? '', onChange: update }) : <textarea aria-label={`Código de ${active}`} value={files[active]} readOnly={readOnly} onChange={event => update(event.target.value)} spellCheck={false} />)}
    </div>
  </div>;
}
