import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faBars,
  faBell,
  faChartColumn,
  faCircleCheck,
  faClockRotateLeft,
  faDatabase,
  faFileImport,
  faFolderOpen,
  faGear,
  faGlobe,
  faHardDrive,
  faHouse,
  faLink,
  faMagnifyingGlass,
  faPlus,
  faTable,
  faListCheck,
  faXmark,
  faFileLines,
  faShieldHalved,
  faFilter,
  faFileExport,
  faEye,
  faPen,
  faTrash,
  faCopy,
  faArrowLeft,
  faGripVertical,
  faTextWidth,
  faAlignLeft,
  faHashtag,
  faCalendarDays,
  faEnvelope,
  faPhone,
  faList,
  faCircleDot,
  faSquareCheck,
  faPaperclip,
  faFloppyDisk,
  faXmark as faClose,
  faFileExcel,
  faFilePdf,
  faFileWord,
  faFileImage,
  faFileCsv,
  faFolderPlus,
  faDownload,
  faCloudArrowUp,
  faCalendar,
  faShield,
  faLock,
  faSliders,
  faMoon,
  faSun,
  faKey,
  faArrowRight,
  faCircleInfo,
  faFileZipper,
  faFile,
  faChevronDown,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons'
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  createFolder,
  deleteForm as removeForm,
  deleteVaultFile as removeVaultFile,
  defaultSettings,
  getFolders,
  initializeVault,
  initializeTimetables,
  isDesktopVault,
  logActivity,
  readVaultFile,
  saveCollection,
  saveFile,
  deleteRecord as removeRecord,
  saveForm as persistForm,
  saveRecord as persistRecord,
  saveSettings as persistSettings,
} from './lib/vault'
import type {
  FieldKind,
  FormField,
  OnlineCollection,
  VaultActivity,
  VaultFile,
  VaultForm,
  VaultRecord,
  VaultSettings,
  TimetableDocument,
} from './lib/vault'
import { exportSpreadsheet, readSpreadsheet } from './lib/spreadsheet'
import type { SpreadsheetData } from './lib/spreadsheet'
import './App.css'

const TimetableOrganizer = lazy(() => import('./TimetableOrganizer'))

type NavItem = {
  label: string
  icon: IconDefinition
  badge?: number
}

type VaultScreen = 'dashboard' | 'forms' | 'builder' | 'records' | 'files' | 'excel' | 'timetable' | 'online' | 'link-import' | 'reports' | 'settings' | 'module'

type ActionDialog =
  | {
      kind: 'confirm'
      title: string
      description: string
      confirmLabel: string
      onConfirm: () => Promise<void>
    }
  | {
      kind: 'prompt'
      title: string
      description: string
      label: string
      placeholder: string
      confirmLabel: string
      onConfirm: (value: string) => Promise<void>
    }

const screensByNav: Record<string, VaultScreen> = {
  Dashboard: 'dashboard',
  Records: 'records',
  Views: 'reports',
  Attachments: 'files',
  'Storage Manager': 'files',
  Forms: 'forms',
  'Import / Export': 'excel',
  'Forms Manager': 'forms',
  'Records Manager': 'records',
  'Files Manager': 'files',
  'Excel Center': 'excel',
  'Timetable Organizer': 'timetable',
  'Online Collections': 'online',
  'Link Importation': 'link-import',
  Reports: 'reports',
  'Settings & Backup': 'settings',
}

const navItems: NavItem[] = [
  { label: 'Dashboard', icon: faHouse },
  { label: 'Storage Manager', icon: faHardDrive },
  { label: 'Timetable Organizer', icon: faCalendarDays },
  { label: 'Online Collections', icon: faGlobe },
  { label: 'Link Importation', icon: faLink },
  { label: 'Reports', icon: faChartColumn },
]

const fieldTypes: { kind: FieldKind; icon: IconDefinition }[] = [
  { kind: 'Short text', icon: faTextWidth },
  { kind: 'Long text', icon: faAlignLeft },
  { kind: 'Number', icon: faHashtag },
  { kind: 'Date', icon: faCalendarDays },
  { kind: 'Email', icon: faEnvelope },
  { kind: 'Phone', icon: faPhone },
  { kind: 'Dropdown', icon: faList },
  { kind: 'Radio', icon: faCircleDot },
  { kind: 'Checkboxes', icon: faSquareCheck },
  { kind: 'File upload', icon: faPaperclip },
]

function FormsManager({
  forms,
  search,
  onSearch,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  forms: VaultForm[]
  search: string
  onSearch: (value: string) => void
  onEdit: (form: VaultForm) => void
  onDuplicate: (form: VaultForm) => void
  onDelete: (form: VaultForm) => void
}) {
  const [category, setCategory] = useState('All categories')
  const [previewForm, setPreviewForm] = useState<VaultForm | null>(null)
  const categories = ['All categories', ...new Set(forms.map((form) => form.category))]
  const filteredForms = forms.filter((form) => {
    const matchesSearch = `${form.title} ${form.description} ${form.category}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (category === 'All categories' || form.category === category)
  })

  return (
    <div className="forms-page">
      <section className="forms-summary">
        <div><span className="summary-icon blue"><FontAwesomeIcon icon={faListCheck} /></span><span><small>Total forms</small><strong>{forms.length}</strong></span></div>
        <div><span className="summary-icon violet"><FontAwesomeIcon icon={faDatabase} /></span><span><small>Total records</small><strong>{forms.reduce((sum, form) => sum + form.records, 0).toLocaleString()}</strong></span></div>
        <div><span className="summary-icon green"><FontAwesomeIcon icon={faCircleCheck} /></span><span><small>Active forms</small><strong>{forms.length}</strong></span></div>
      </section>

      <section className="panel forms-browser">
        <div className="forms-toolbar">
          <label className="list-search">
            <FontAwesomeIcon icon={faMagnifyingGlass} />
            <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search forms..." />
          </label>
          <label className="category-select">
            <FontAwesomeIcon icon={faFilter} />
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
        </div>

        <div className="forms-grid">
          {filteredForms.map((form) => (
            <article className="form-card" key={form.id}>
              <div className="form-card-top">
                <span className={`form-symbol ${form.color}`}><FontAwesomeIcon icon={faListCheck} /></span>
              </div>
              <div className="form-card-title">{form.title}</div>
              <p>{form.description}</p>
              <div className="form-card-meta"><span>{form.category}</span><span>{form.fields.length} fields</span></div>
              <div className="form-card-footer">
                <span><FontAwesomeIcon icon={faDatabase} /> {form.records} records</span>
                <span>Edited {form.updated}</span>
              </div>
              <div className="form-card-actions">
                <button onClick={() => onEdit(form)}><FontAwesomeIcon icon={faPen} /> Edit</button>
                <button onClick={() => setPreviewForm(form)}><FontAwesomeIcon icon={faEye} /> Preview</button>
                <button aria-label={`Duplicate ${form.title}`} onClick={() => onDuplicate(form)}><FontAwesomeIcon icon={faCopy} /></button>
                <button aria-label={`Delete ${form.title}`} title={`Delete ${form.title}`} onClick={() => onDelete(form)}><FontAwesomeIcon icon={faTrash} /></button>
              </div>
            </article>
          ))}
          {filteredForms.length === 0 && <div className="empty-state"><FontAwesomeIcon icon={faMagnifyingGlass} /><strong>No forms found</strong><span>Try another search or category.</span></div>}
        </div>
      </section>
      {previewForm && <div className="modal-backdrop" role="presentation" onClick={() => setPreviewForm(null)}>
        <section className="record-modal panel" role="dialog" aria-modal="true" aria-labelledby="form-preview-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-heading"><div><h2 id="form-preview-title">{previewForm.title}</h2><p>{previewForm.description || 'Form preview'}</p></div><button onClick={() => setPreviewForm(null)} aria-label="Close preview"><FontAwesomeIcon icon={faClose} /></button></div>
          {previewForm.fields.length ? previewForm.fields.map((field) => <label key={field.id}>{field.label}{field.required && ' *'}<FieldValueInput field={field} disabled value="" onChange={() => undefined} /></label>) : <div className="empty-state">This form has no fields.</div>}
        </section>
      </div>}
    </div>
  )
}

function FormBuilder({
  form,
  onBack,
  onSave,
}: {
  form: VaultForm | null
  onBack: () => void
  onSave: (title: string, description: string, fields: FormField[], category: string) => void
}) {
  const [title, setTitle] = useState(form?.title ?? '')
  const [description, setDescription] = useState(form?.description ?? '')
  const [category, setCategory] = useState(form?.category ?? 'General')
  const [fields, setFields] = useState<FormField[]>(form?.fields ?? [])
  const [previewOpen, setPreviewOpen] = useState(false)

  const addField = (kind: FieldKind) => {
    setFields((current) => [...current, {
      id: `${Date.now()}-${current.length}`,
      label: `${kind} question`,
      kind,
      required: false,
    }])
  }

  return (
    <section className="builder-page">
      <div className="builder-toolbar">
        <button className="back-button" onClick={onBack}><FontAwesomeIcon icon={faArrowLeft} /> Forms</button>
        <span className="save-status"><i /> Changes save when you select Save Form</span>
        <div className="builder-toolbar-actions">
          <button className="secondary-button" onClick={() => setPreviewOpen(true)}><FontAwesomeIcon icon={faEye} /> Preview</button>
          <button className="primary-button" onClick={() => onSave(title, description, fields, category)}><FontAwesomeIcon icon={faFloppyDisk} /> Save Form</button>
        </div>
      </div>
      <div className="builder-layout">
        <aside className="field-palette panel">
          <div className="builder-side-heading"><strong>Add a field</strong><span>Click a field to add it</span></div>
          <div className="field-type-list">
            {fieldTypes.map(({ kind, icon }) => (
              <button key={kind} onClick={() => addField(kind)}><FontAwesomeIcon icon={icon} /><span>{kind}</span><FontAwesomeIcon icon={faPlus} className="field-add" /></button>
            ))}
          </div>
        </aside>
        <div className="form-canvas-wrap">
          <div className="canvas-caption"><span>FORM CANVAS</span><span>{fields.length} fields</span></div>
          <div className="form-canvas">
            <div className="canvas-cover" />
            <div className="canvas-content">
              <input className="form-title-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Untitled form" aria-label="Form title" />
              <textarea className="form-description-input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Add a description to help people understand this form" aria-label="Form description" rows={2} />
              {fields.map((field, index) => (
                <article className="builder-field" key={field.id}>
                  <button className="field-drag" aria-label="Reorder field"><FontAwesomeIcon icon={faGripVertical} /></button>
                  <div className="builder-field-content">
                    <div className="field-label-row">
                      <input value={field.label} onChange={(event) => setFields((current) => current.map((item) => item.id === field.id ? { ...item, label: event.target.value } : item))} aria-label={`Field ${index + 1} label`} />
                      {field.required && <span className="required-mark">*</span>}
                    </div>
                    <span className="field-type-caption">{field.kind}</span>
                    <div className="field-placeholder">{field.kind === 'Long text' ? 'Long answer text' : `Enter ${field.kind.toLowerCase()}`}</div>
                  </div>
                  <div className="builder-field-tools">
                    <label><input type="checkbox" checked={field.required} onChange={(event) => setFields((current) => current.map((item) => item.id === field.id ? { ...item, required: event.target.checked } : item))} /> Required</label>
                    <button aria-label="Delete field" onClick={() => setFields((current) => current.filter((item) => item.id !== field.id))}><FontAwesomeIcon icon={faTrash} /></button>
                  </div>
                </article>
              ))}
              <button className="add-field-empty" onClick={() => addField('Short text')}><FontAwesomeIcon icon={faPlus} /> Add a field</button>
            </div>
          </div>
        </div>
        <aside className="form-settings panel">
          <div className="builder-side-heading"><strong>Form settings</strong><span>Customize your form</span></div>
          <label>Form name<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give your form a name" /></label>
          <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option>General</option><option>Business</option><option>HR</option><option>Operations</option><option>Events</option><option>Personal</option></select></label>
          <div className="settings-divider" />
          <strong className="settings-subheading">Form options</strong>
          <label className="setting-check"><input type="checkbox" defaultChecked disabled /> Allow multiple submissions (online)</label>
          <label className="setting-check"><input type="checkbox" disabled /> Require sign-in (online)</label>
          <div className="settings-note"><FontAwesomeIcon icon={faCircleCheck} /> Your form is stored in this local vault.</div>
        </aside>
      </div>
      {previewOpen && <div className="modal-backdrop" role="presentation" onClick={() => setPreviewOpen(false)}>
        <section className="record-modal panel" role="dialog" aria-modal="true" aria-labelledby="builder-preview-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-heading"><div><h2 id="builder-preview-title">{title || 'Untitled form'}</h2><p>{description || 'Form preview'}</p></div><button onClick={() => setPreviewOpen(false)} aria-label="Close preview"><FontAwesomeIcon icon={faClose} /></button></div>
          {fields.length ? fields.map((field) => <label key={field.id}>{field.label}{field.required && ' *'}<FieldValueInput field={field} disabled value="" onChange={() => undefined} /></label>) : <div className="empty-state">Add fields to preview this form.</div>}
        </section>
      </div>}
    </section>
  )
}

function FieldValueInput({
  field,
  value,
  disabled = false,
  onChange,
}: {
  field: FormField
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  if (field.kind === 'Long text') {
    return <textarea disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
  }
  if (field.kind === 'Checkboxes') {
    return <input type="checkbox" disabled={disabled} checked={value === 'true'} onChange={(event) => onChange(String(event.target.checked))} />
  }
  const type = field.kind === 'Number' ? 'number'
    : field.kind === 'Date' ? 'date'
      : field.kind === 'Email' ? 'email'
        : field.kind === 'Phone' ? 'tel' : 'text'
  return <input type={type} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
}

function RecordsManager({
  records,
  forms,
  onExport,
  onSave,
  onDelete,
}: {
  records: VaultRecord[]
  forms: VaultForm[]
  onExport: () => void
  onSave: (record: VaultRecord) => Promise<boolean>
  onDelete: (record: VaultRecord) => void | Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [formFilter, setFormFilter] = useState('All forms')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [selectedRecord, setSelectedRecord] = useState<VaultRecord | null>(null)
  const [editing, setEditing] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})
  const filteredRecords = records.filter((record) => {
    const matchesQuery = `${record.id} ${record.name} ${record.form}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery &&
      (formFilter === 'All forms' || record.form === formFilter) &&
      (statusFilter === 'All statuses' || record.status === statusFilter)
  })
  const openRecord = (record: VaultRecord, edit: boolean) => {
    setSelectedRecord(record)
    setEditing(edit)
    setDraftName(record.name)
    setDraftValues(record.values)
  }

  return (
    <div className="records-page">
      <section className="records-stats">
        <div><span className="records-stat-icon blue"><FontAwesomeIcon icon={faDatabase} /></span><span><small>Total records</small><strong>{records.length.toLocaleString()}</strong><em>Across {forms.length} forms</em></span></div>
        <div><span className="records-stat-icon green"><FontAwesomeIcon icon={faCircleCheck} /></span><span><small>Complete</small><strong>{records.filter((record) => record.status === 'Complete').length.toLocaleString()}</strong><em>Saved in your vault</em></span></div>
        <div><span className="records-stat-icon orange"><FontAwesomeIcon icon={faClockRotateLeft} /></span><span><small>Drafts</small><strong>{records.filter((record) => record.status === 'Draft').length.toLocaleString()}</strong><em>Awaiting completion</em></span></div>
      </section>
      <section className="panel records-panel">
        <div className="records-toolbar">
          <label className="list-search"><FontAwesomeIcon icon={faMagnifyingGlass} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search records..." /></label>
          <label className="category-select"><FontAwesomeIcon icon={faFilter} /><select value={formFilter} onChange={(event) => setFormFilter(event.target.value)}><option>All forms</option>{forms.map((form) => <option key={form.id}>{form.title}</option>)}</select></label>
          <label className="category-select status-filter"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All statuses</option><option>Complete</option><option>Draft</option></select></label>
          <button className="secondary-button export-button" onClick={onExport}><FontAwesomeIcon icon={faFileExport} /> Export</button>
        </div>
        <div className="records-table-wrap">
          <table className="records-table">
            <thead><tr><th></th><th>RECORD</th><th>FORM</th><th>DATE ADDED</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
            <tbody>
              {filteredRecords.map((record) => (
                <tr key={record.id}>
                  <td></td>
                  <td><div className="record-person"><span>{record.name.split(' ').map((part) => part[0]).join('')}</span><div><strong>{record.name}</strong><small>{record.id}</small></div></div></td>
                  <td><span className="record-form"><FontAwesomeIcon icon={faListCheck} /> {record.form}</span></td>
                  <td>{record.date}</td>
                  <td><span className={`record-status ${record.status.toLowerCase()}`}><i />{record.status}</span></td>
                  <td><div className="record-actions"><button aria-label={`View ${record.id}`} onClick={() => openRecord(record, false)}><FontAwesomeIcon icon={faEye} /></button><button aria-label={`Edit ${record.id}`} onClick={() => openRecord(record, true)}><FontAwesomeIcon icon={faPen} /></button><button aria-label={`Delete ${record.id}`} onClick={() => void onDelete(record)}><FontAwesomeIcon icon={faTrash} /></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredRecords.length === 0 && <div className="empty-state"><strong>No records found</strong><span>Try adjusting your filters.</span></div>}
        </div>
        <div className="table-footer"><span>Showing <strong>{filteredRecords.length}</strong> of <strong>{records.length}</strong> records</span></div>
      </section>
      {selectedRecord && <div className="modal-backdrop" role="presentation" onClick={() => setSelectedRecord(null)}>
        <section className="record-modal panel" role="dialog" aria-modal="true" aria-labelledby="record-detail-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-heading"><div><h2 id="record-detail-title">{editing ? 'Edit record' : selectedRecord.name}</h2><p>{selectedRecord.form} · {selectedRecord.id}</p></div><button onClick={() => setSelectedRecord(null)} aria-label="Close record"><FontAwesomeIcon icon={faClose} /></button></div>
          {editing && <label>Record name<input value={draftName} onChange={(event) => setDraftName(event.target.value)} /></label>}
          {(forms.find((form) => form.id === selectedRecord.formId)?.fields ?? Object.keys(selectedRecord.values).map((label) => ({ id: label, label, kind: 'Short text' as FieldKind, required: false }))).map((field) => <label key={field.id}>{field.label}{field.required && ' *'}<FieldValueInput field={field} disabled={!editing} value={draftValues[field.label] ?? ''} onChange={(value) => setDraftValues((current) => ({ ...current, [field.label]: value }))} /></label>)}
          <div className="modal-actions"><button className="secondary-button" onClick={() => setSelectedRecord(null)}>Close</button>{editing && <button className="primary-button" disabled={!draftName.trim()} onClick={() => void onSave({ ...selectedRecord, name: draftName.trim(), values: draftValues }).then((saved) => { if (saved) setSelectedRecord(null) })}><FontAwesomeIcon icon={faFloppyDisk} /> Save changes</button>}</div>
        </section>
      </div>}
    </div>
  )
}

function FilesManager({
  files,
  folders: savedFolders,
  onCreateFolder,
  onDownload,
  onDelete,
  deletingFileId,
}: {
  files: VaultFile[]
  folders: string[]
  onCreateFolder: () => void
  onDownload: (file: VaultFile) => void
  onDelete: (file: VaultFile) => void
  deletingFileId: string
}) {
  const [folder, setFolder] = useState('All Files')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [sort, setSort] = useState('Last modified')
  const folders = ['All Files', ...new Set([...savedFolders, ...files.map((file) => file.folder)])]
  const visibleFiles = files.filter((file) =>
    (folder === 'All Files' || file.folder === folder) &&
    `${file.name} ${file.folder} ${file.type}`.toLowerCase().includes(query.toLowerCase()))
    .sort((left, right) => sort === 'Name A-Z' ? left.name.localeCompare(right.name)
      : sort === 'File size' ? right.sizeBytes - left.sizeBytes
        : (right.updatedAt ?? 0) - (left.updatedAt ?? 0))
  const fileIcon = (type: string) => type === 'PDF' ? faFilePdf
    : type === 'XLSX' ? faFileExcel
      : type === 'DOCX' ? faFileWord
        : type === 'JPG' ? faFileImage
          : type === 'CSV' ? faFileCsv
            : type === 'ZIP' ? faFileZipper : faFile

  return (
    <div className="files-page">
      <section className="files-overview">
        <div><span className="files-overview-icon blue"><FontAwesomeIcon icon={faFolderOpen} /></span><span><small>Total files</small><strong>{files.length}</strong><em>Across all folders</em></span></div>
        <div><span className="files-overview-icon violet"><FontAwesomeIcon icon={faHardDrive} /></span><span><small>Storage used</small><strong>{formatBytes(files.reduce((sum, file) => sum + file.sizeBytes, 0))}</strong><em>Stored in your vault</em></span></div>
        <div><span className="files-overview-icon green"><FontAwesomeIcon icon={faFolderPlus} /></span><span><small>Folders</small><strong>{folders.length - 1}</strong><em>Organized locally</em></span></div>
      </section>
      <div className="files-layout">
        <aside className="panel folders-panel">
          <div className="subpanel-heading"><strong>My Folders</strong></div>
          {folders.map((name, index) => (
            <button key={name} className={`folder-nav ${folder === name ? 'selected' : ''}`} onClick={() => setFolder(name)}>
              <FontAwesomeIcon icon={index === 0 ? faFolderOpen : faFile} /><span>{name}</span><small>{index === 0 ? files.length : files.filter((file) => file.folder === name).length}</small>
            </button>
          ))}
          <button className="new-folder-button" onClick={onCreateFolder}><FontAwesomeIcon icon={faFolderPlus} /> New Folder</button>
        </aside>
        <section className="panel file-browser">
          <div className="file-browser-heading">
            <div><h2>{folder}</h2><p>Browse and organize your files</p></div>
          </div>
          <div className="file-toolbar">
            <label className="list-search"><FontAwesomeIcon icon={faMagnifyingGlass} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files..." /></label>
            <label className="category-select"><FontAwesomeIcon icon={faFilter} /><select aria-label="Sort files" value={sort} onChange={(event) => setSort(event.target.value)}><option>Last modified</option><option>Name A-Z</option><option>File size</option></select></label>
            <div className="view-switch"><button className={view === 'list' ? 'selected' : ''} onClick={() => setView('list')} aria-label="List view"><FontAwesomeIcon icon={faList} /></button><button className={view === 'grid' ? 'selected' : ''} onClick={() => setView('grid')} aria-label="Grid view"><FontAwesomeIcon icon={faTable} /></button></div>
          </div>
          {view === 'list' ? (
            <div className="file-list">
              <div className="file-list-header"><span>NAME</span><span>FOLDER</span><span>SIZE</span><span>MODIFIED</span><span /><span /></div>
              {visibleFiles.map((file) => <article className="file-row" key={file.id}>
                <span className={`file-type-icon ${file.type.toLowerCase()}`}><FontAwesomeIcon icon={fileIcon(file.type)} /></span>
                <span className="file-name-cell"><strong>{file.name}</strong><small>{file.type} file</small></span>
                <span className="file-folder-cell"><FontAwesomeIcon icon={faFolderOpen} /> {file.folder}</span>
                <span>{file.size}</span><span>{file.updated}</span>
                <button className="card-menu" aria-label={`Download ${file.name}`} onClick={() => onDownload(file)} title="Download stored file"><FontAwesomeIcon icon={faDownload} /></button>
                <button className="card-menu file-delete-button" aria-label={`Delete ${file.name}`} disabled={deletingFileId === file.id} onClick={() => onDelete(file)} title="Delete stored file and linked timetable"><FontAwesomeIcon icon={faTrash} /></button>
              </article>)}
              {visibleFiles.length === 0 && <div className="empty-state">No matching files.</div>}
            </div>
          ) : (
            <div className="file-grid">
              {visibleFiles.map((file) => <article className="file-tile" key={file.id}>
                <span className={`file-type-icon ${file.type.toLowerCase()}`}><FontAwesomeIcon icon={fileIcon(file.type)} /></span>
                <strong>{file.name}</strong><small>{file.folder} · {file.size}</small>
                <button className="card-menu" aria-label={`Download ${file.name}`} onClick={() => onDownload(file)} title="Download stored file"><FontAwesomeIcon icon={faDownload} /></button>
                <button className="card-menu file-delete-button" aria-label={`Delete ${file.name}`} disabled={deletingFileId === file.id} onClick={() => onDelete(file)} title="Delete stored file and linked timetable"><FontAwesomeIcon icon={faTrash} /></button>
              </article>)}
            </div>
          )}
          <div className="file-browser-footer">Showing {visibleFiles.length} of {files.length} files <span>Total storage: <strong>{formatBytes(files.reduce((sum, file) => sum + file.sizeBytes, 0))}</strong></span></div>
        </section>
      </div>
    </div>
  )
}

function ExcelCenter({
  forms,
  records,
  files,
  onImport,
  showToast,
}: {
  forms: VaultForm[]
  records: VaultRecord[]
  files: VaultFile[]
  onImport: (file: File, sheet: string) => Promise<void>
  showToast: (message: string) => void
}) {
  const [workbook, setWorkbook] = useState<File | null>(null)
  const [sheet, setSheet] = useState('')
  const [preview, setPreview] = useState<SpreadsheetData | null>(null)
  const [busy, setBusy] = useState(false)

  const selectWorkbook = async (file?: File) => {
    if (!file) return
    try {
      const data = await readSpreadsheet(file)
      setWorkbook(file)
      setPreview(data)
      setSheet(data.sheets[0] ?? '')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not read the spreadsheet')
      setWorkbook(null)
      setPreview(null)
    }
  }

  const changeSheet = async (name: string) => {
    setSheet(name)
    if (!workbook) return
    try {
      setPreview(await readSpreadsheet(workbook, name))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not read the worksheet')
    }
  }

  const importWorkbook = async () => {
    if (!workbook || !sheet) return
    setBusy(true)
    try {
      await onImport(workbook, sheet)
      setWorkbook(null)
      setPreview(null)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Spreadsheet import failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="excel-page">
      <section className="excel-summary">
        <div><span className="excel-icon green"><FontAwesomeIcon icon={faFileExcel} /></span><span><small>Spreadsheet files</small><strong>{files.filter((file) => ['XLSX', 'CSV'].includes(file.type)).length}</strong></span></div>
        <div><span className="excel-icon blue"><FontAwesomeIcon icon={faTable} /></span><span><small>Local records</small><strong>{records.length.toLocaleString()}</strong></span></div>
        <div><span className="excel-icon violet"><FontAwesomeIcon icon={faListCheck} /></span><span><small>Available forms</small><strong>{forms.length}</strong></span></div>
      </section>
      <div className="excel-workspace">
        <section className="panel excel-import-panel">
          <div className="section-title"><span className="excel-title-icon"><FontAwesomeIcon icon={faFileImport} /></span><div><h2>Import spreadsheet</h2><p>Bring Excel or CSV data into your vault</p></div></div>
          <label className="excel-dropzone">
            <input type="file" accept=".xlsx,.csv" onChange={(event) => void selectWorkbook(event.target.files?.[0])} />
            <span className="dropzone-icon"><FontAwesomeIcon icon={faCloudArrowUp} /></span>
            <strong>{workbook?.name ?? 'Choose an Excel or CSV file'}</strong>
            <small>{workbook ? `${preview?.rows.length ?? 0} rows · ${preview?.headers.length ?? 0} columns` : 'or click to browse · XLSX or CSV up to 25 MB'}</small>
            <span className="browse-button">Choose File</span>
          </label>
          <div className="import-options">
            <label>Worksheet<select value={sheet} onChange={(event) => void changeSheet(event.target.value)} disabled={!preview || preview.sheets.length === 1}>{preview?.sheets.map((name) => <option key={name}>{name}</option>) ?? <option>Select a file first</option>}</select></label>
          </div>
          <button className="primary-button import-action" disabled={!workbook || !preview || busy} onClick={() => void importWorkbook()}><FontAwesomeIcon icon={faFileImport} /> {busy ? 'Importing...' : 'Import as a new form'}</button>
        </section>
        <section className="panel excel-help-panel">
          <div className="section-title"><span className="excel-title-icon pale"><FontAwesomeIcon icon={faCircleInfo} /></span><div><h2>Import tips</h2><p>Get the best results from your data</p></div></div>
          <div className="import-tip"><span>1</span><p><strong>Prepare your spreadsheet</strong><small>Use a clear header row with a name for each column.</small></p></div>
          <div className="import-tip"><span>2</span><p><strong>Review your data</strong><small>Preview the first rows before importing them as records.</small></p></div>
          <div className="import-tip"><span>3</span><p><strong>Keep the original</strong><small>Your uploaded workbook stays unchanged.</small></p></div>
          <div className="excel-supported"><FontAwesomeIcon icon={faShieldHalved} /> Your data stays in your local vault.</div>
        </section>
      </div>
      <section className="panel workbook-preview">
        <div className="file-browser-heading"><div><h2>Spreadsheet preview</h2><p>{workbook ? `${workbook.name} · ${sheet} · ${preview?.rows.length ?? 0} rows` : 'Select a spreadsheet to preview its contents.'}</p></div><button className="secondary-button" disabled={!records.length} onClick={() => void exportSpreadsheet(['Record ID', 'Name', 'Form', 'Status', 'Date'], records.map((record) => [record.id, record.name, record.form, record.status, record.date]), 'my-local-vault-records.xlsx')}><FontAwesomeIcon icon={faDownload} /> Export records</button></div>
        {preview ? <div className="records-table-wrap"><table className="records-table"><thead><tr><th>#</th>{preview.headers.map((header, index) => <th key={`${header}-${index}`}>{header}</th>)}</tr></thead><tbody>{preview.rows.slice(0, 10).map((row, rowIndex) => <tr key={rowIndex}><td>{rowIndex + 1}</td>{preview.headers.map((header, index) => <td key={`${header}-${index}`}>{row[index] ?? ''}</td>)}</tr>)}</tbody></table></div> : <div className="empty-state"><FontAwesomeIcon icon={faFileExcel} /><strong>No spreadsheet selected</strong><span>Choose an .xlsx or .csv file to preview it.</span></div>}
      </section>
    </div>
  )
}

function OnlineCollections({
  items,
}: {
  items: OnlineCollection[]
}) {
  return (
    <div className="online-page">
      <section className="online-summary">
        <div><span className="online-stat-icon blue"><FontAwesomeIcon icon={faGlobe} /></span><span><small>Total collections</small><strong>{items.length}</strong></span></div>
        <div><span className="online-stat-icon green"><FontAwesomeIcon icon={faCircleCheck} /></span><span><small>Active</small><strong>{items.filter((item) => item.status === 'Active').length}</strong></span></div>
        <div><span className="online-stat-icon violet"><FontAwesomeIcon icon={faDatabase} /></span><span><small>Total submissions</small><strong>{items.reduce((sum, item) => sum + item.submissions, 0)}</strong></span></div>
      </section>
      <div className="online-heading-row"><div><h2>Your collection drafts</h2><p>Draft metadata is stored locally. Publishing and submissions need the future online server.</p></div></div>
      <section className="online-grid">
        {items.map((item) => <article className="online-card panel" key={item.id}>
          <div className={`online-card-cover ${item.color}`}><span><FontAwesomeIcon icon={faGlobe} /></span></div>
          <div className="online-card-body"><div className="online-card-title"><h3>{item.name}</h3><span className={`status ${item.status.toLowerCase()}`}><i />{item.status}</span></div><p>{item.updated}</p>
            <div className="collection-metrics"><span><strong>{item.submissions}</strong> submissions</span><span><strong>{Math.min(item.submissions, 100)}%</strong> response goal</span></div>
            <div className="collection-progress"><span><i style={{ width: `${Math.min(item.submissions, 100)}%` }} /></span></div>
          </div>
        </article>)}
      </section>
      <section className="online-note"><FontAwesomeIcon icon={faCircleInfo} /><span><strong>Online publishing is not yet configured.</strong> These drafts remain local; no submissions or share links are simulated.</span></section>
    </div>
  )
}

function LinkImportation() {
  return (
    <div className="link-import-page">
      <section className="link-import-hero">
        <div className="link-hero-icon"><FontAwesomeIcon icon={faLink} /></div>
        <div><p className="eyebrow">FUTURE ONLINE SERVICE</p><h2>Online import is not configured</h2><p>Owner links require a hosted Node.js service. Local vault features work without that service.</p></div>
      </section>
      <div className="link-import-grid">
        <section className="panel connect-panel">
          <div className="section-title"><span className="excel-title-icon"><FontAwesomeIcon icon={faLink} /></span><div><h2>What is needed</h2><p>This feature depends on the future online server.</p></div></div>
          <div className="security-info"><FontAwesomeIcon icon={faCircleInfo} /><div><strong>No remote connection is available yet</strong><p>Link validation, fetching submissions, and attachment downloads will be enabled after the Node.js service and owner authentication are implemented.</p></div></div>
          <div className="local-only-note"><FontAwesomeIcon icon={faShieldHalved} /> Local SQLite records remain available offline.</div>
        </section>
        <aside className="panel link-how-panel"><h2>Planned connection flow</h2><div className="link-step"><span>1</span><div><strong>Authenticate owner link</strong><p>Verify the collection owner and secure access token.</p></div></div><div className="link-step"><span>2</span><div><strong>Review incoming records</strong><p>Preview submissions and identify previously imported items.</p></div></div><div className="link-step"><span>3</span><div><strong>Import into SQLite</strong><p>Store selected submissions and downloaded attachments locally.</p></div></div></aside>
      </div>
      <section className="panel import-history"><div className="file-browser-heading"><div><h2>Import history</h2><p>Remote imports will be listed here once the server is available.</p></div></div><div className="empty-state"><FontAwesomeIcon icon={faClockRotateLeft} /><strong>No imports yet</strong><span>There are no fabricated import records in this vault.</span></div></section>
    </div>
  )
}

function ReportsDashboard({
  forms,
  records,
  files,
  collections,
  activities,
}: {
  forms: VaultForm[]
  records: VaultRecord[]
  files: VaultFile[]
  collections: OnlineCollection[]
  activities: VaultActivity[]
}) {
  const [period, setPeriod] = useState('Last 30 days')
  const [calendar] = useState(() => {
    const now = new Date()
    const year = now.getUTCFullYear()
    const todayStart = Date.UTC(year, now.getUTCMonth(), now.getUTCDate())
    return {
      year,
      todayStart,
      yearStart: Date.UTC(year, 0, 1),
      days: Array.from({ length: 30 }, (_, index) => {
        const timestamp = todayStart - (29 - index) * 24 * 60 * 60 * 1000
        return {
          timestamp,
          key: dateBucketKey(timestamp, 'day'),
          label: new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric' }).format(timestamp),
        }
      }),
      months: Array.from({ length: 12 }, (_, month) => {
        const timestamp = Date.UTC(year, month, 1)
        return {
          key: dateBucketKey(timestamp, 'month'),
          label: new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short' }).format(timestamp),
        }
      }),
    }
  })
  const fileBytes = files.reduce((total, file) => total + file.sizeBytes, 0)
  const reportStart = period === 'This year'
    ? calendar.yearStart
    : calendar.todayStart - (period === 'Last 7 days' ? 6 : 29) * 24 * 60 * 60 * 1000
  const reportRecords = records.filter((record) => Date.parse(record.createdAt ?? record.date) >= reportStart)
  const allFormsBreakdown = forms.map((form) => ({
    title: form.title,
    count: records.filter((record) => record.formId === form.id).length,
  })).sort((left, right) => right.count - left.count)
  const leadingForms = allFormsBreakdown.slice(0, 3)
  const otherCount = allFormsBreakdown.slice(3).reduce((total, form) => total + form.count, 0)
  const byForm = otherCount ? [...leadingForms, { title: 'Other forms', count: otherCount }] : allFormsBreakdown.slice(0, 4)
  const totalByForm = allFormsBreakdown.reduce((total, form) => total + form.count, 0)
  const colorClasses = ['blue-dot', 'violet-dot', 'orange-dot', 'green-dot']
  const chartBuckets = period === 'This year'
    ? calendar.months.map((month) => ({
        ...month,
        count: records.filter((record) => dateBucketKey(Date.parse(record.createdAt ?? record.date), 'month') === month.key).length,
      }))
    : calendar.days.slice(period === 'Last 7 days' ? 23 : 0).map((day) => ({
        ...day,
        count: records.filter((record) => dateBucketKey(Date.parse(record.createdAt ?? record.date), 'day') === day.key).length,
      }))
  const maxDailyRecords = Math.max(...chartBuckets.map((bucket) => bucket.count), 1)
  const breakdownColors = ['#4d88df', '#8171d5', '#e5a45c', '#53a67e']
  const breakdownGradient = byForm.length
    ? `conic-gradient(${byForm.reduce((state, form, index) => {
        const end = state.end + (totalByForm ? (form.count / totalByForm) * 100 : 0)
        return { end, segments: [...state.segments, `${breakdownColors[index]} ${state.end}% ${end}%`] }
      }, { end: 0, segments: [] as string[] }).segments.join(', ')})`
    : 'conic-gradient(#e9edf3 0% 100%)'

  return (
    <div className="reports-page">
      <div className="reports-toolbar"><div><h2>Vault activity</h2><p>Summary of your local information</p></div><label className="category-select"><FontAwesomeIcon icon={faCalendar} /><select value={period} onChange={(event) => setPeriod(event.target.value)}><option>Last 30 days</option><option>Last 7 days</option><option>This year</option></select></label><button className="secondary-button" disabled={!reportRecords.length} onClick={() => void exportSpreadsheet(['Record ID', 'Name', 'Form', 'Status', 'Date'], reportRecords.map((record) => [record.id, record.name, record.form, record.status, record.date]), 'my-local-vault-report.xlsx')}><FontAwesomeIcon icon={faFileExport} /> Export report</button></div>
      <section className="report-stats">
        <div><span className="report-stat-icon blue"><FontAwesomeIcon icon={faDatabase} /></span><small>Total records</small><strong>{records.length.toLocaleString()}</strong><em>Stored locally</em></div>
        <div><span className="report-stat-icon violet"><FontAwesomeIcon icon={faListCheck} /></span><small>Forms created</small><strong>{forms.length}</strong><em>Custom forms</em></div>
        <div><span className="report-stat-icon orange"><FontAwesomeIcon icon={faFolderOpen} /></span><small>Files stored</small><strong>{files.length}</strong><em>{formatBytes(fileBytes)} used</em></div>
        <div><span className="report-stat-icon green"><FontAwesomeIcon icon={faGlobe} /></span><small>Online submissions</small><strong>{collections.reduce((sum, item) => sum + item.submissions, 0)}</strong><em>Online service not configured</em></div>
      </section>
      <div className="report-charts">
        <section className="panel chart-panel"><div className="panel-heading"><div><h2>Records over time</h2><p>Records created · {period.toLowerCase()}</p></div></div>{records.length ? <div className="chart-area"><div className="chart-y-labels"><span>{maxDailyRecords}</span><span>{Math.ceil(maxDailyRecords * .75)}</span><span>{Math.ceil(maxDailyRecords * .5)}</span><span>{Math.ceil(maxDailyRecords * .25)}</span><span>0</span></div><div className="bar-chart">{chartBuckets.map((bucket, index) => <div className="bar-column" key={index}><span style={{ height: bucket.count ? `${Math.max(4, (bucket.count / maxDailyRecords) * 100)}%` : '0%' }} /><small>{bucket.label}</small></div>)}</div></div> : <div className="empty-state"><strong>No record history yet</strong><span>Records you add will appear in this chart.</span></div>}</section>
        <section className="panel breakdown-panel"><div className="panel-heading"><div><h2>Records by form</h2><p>Distribution across your forms</p></div></div><div className="donut-wrap"><div className="donut-chart" style={{ background: `radial-gradient(circle, #fff 58%, transparent 60%), ${breakdownGradient}` }}><strong>{records.length.toLocaleString()}</strong><small>records</small></div></div><div className="breakdown-legend">{byForm.length ? byForm.map((form, index) => <div key={form.title}><i className={colorClasses[index]} />{form.title}<strong>{totalByForm ? Math.round((form.count / totalByForm) * 100) : 0}%</strong></div>) : <div>No form records yet.</div>}</div></section>
      </div>
      <div className="report-bottom-grid"><section className="panel report-summary-panel"><div className="panel-heading"><div><h2>Storage summary</h2><p>Local file storage</p></div></div><div className="report-storage-total"><strong>{formatBytes(fileBytes)}</strong><span>across {files.length} files</span></div><div className="storage-categories"><div><span className="dot files" /><span>Files and attachments</span><strong>{files.length}</strong></div><div><span className="dot records" /><span>Database records</span><strong>{records.length}</strong></div><div><span className="dot backups" /><span>Forms</span><strong>{forms.length}</strong></div></div></section><section className="panel report-summary-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest vault updates</p></div></div>{activities.slice(0, 3).map((activity) => <div className="report-activity-row" key={activity.id}><span className="activity-icon blue"><FontAwesomeIcon icon={faClockRotateLeft} /></span><div><strong>{activity.action}</strong><small>{activity.detail}</small></div><time>{new Date(activity.createdAt).toLocaleDateString()}</time></div>)}</section></div>
    </div>
  )
}

function SettingsDashboard({
  initialSettings,
  fileCount,
  fileBytes,
  onSave,
}: {
  initialSettings: VaultSettings
  fileCount: number
  fileBytes: number
  onSave: (settings: VaultSettings) => Promise<void>
}) {
  const [tab, setTab] = useState('General')
  const [draft, setDraft] = useState(initialSettings)
  const update = <K extends keyof VaultSettings>(key: K, value: VaultSettings[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }
  const tabs = [{ name: 'General', icon: faSliders }, { name: 'Appearance', icon: faSun }, { name: 'Storage', icon: faHardDrive }, { name: 'Backup & Restore', icon: faShield }, { name: 'Privacy & Security', icon: faLock }]
  return (
    <div className="settings-page">
      <aside className="panel settings-tabs">{tabs.map((item) => <button key={item.name} className={tab === item.name ? 'active' : ''} onClick={() => setTab(item.name)}><FontAwesomeIcon icon={item.icon} />{item.name}<FontAwesomeIcon icon={faArrowRight} className="settings-tab-arrow" /></button>)}</aside>
      <section className="panel settings-content">
        <div className="settings-content-heading"><div><h2>{tab}</h2><p>Manage your My Local Vault preferences.</p></div></div>
        {tab === 'General' && <>
          <div className="settings-group"><h3>Application preferences</h3><label className="settings-control-row"><span><strong>Application language</strong><small>Choose the language used across the app.</small></span><select value={draft.language} onChange={(event) => update('language', event.target.value)}><option>English</option><option>Kiswahili</option></select></label><label className="settings-control-row"><span><strong>Date format</strong><small>How dates are displayed in your vault.</small></span><select value={draft.dateFormat} onChange={(event) => update('dateFormat', event.target.value)}><option>Nov 28, 2026</option><option>28/11/2026</option><option>2026-11-28</option></select></label><label className="settings-control-row"><span><strong>Startup page</strong><small>Choose the first page when you open the app.</small></span><select value={draft.startupPage} onChange={(event) => update('startupPage', event.target.value)}><option>Dashboard</option><option>Forms Manager</option><option>Records Manager</option></select></label></div>
          <div className="settings-group"><h3>Notifications</h3><div className="settings-control-row"><span><strong>Desktop notifications</strong><small>Store your notification preference.</small></span><button className={`toggle ${draft.notifications ? 'on' : ''}`} onClick={() => update('notifications', !draft.notifications)} aria-label="Toggle desktop notifications"><i /></button></div></div>
        </>}
        {tab === 'Appearance' && <div className="settings-group"><h3>Theme</h3><p className="settings-help">Choose how My Local Vault looks on this device.</p><div className="theme-choices"><button className={!draft.darkMode ? 'chosen' : ''} onClick={() => update('darkMode', false)}><FontAwesomeIcon icon={faSun} /><strong>Light</strong><small>Clean and bright</small></button><button className={draft.darkMode ? 'chosen' : ''} onClick={() => update('darkMode', true)}><FontAwesomeIcon icon={faMoon} /><strong>Dark</strong><small>Preference saved; dark theme is not yet available.</small></button></div></div>}
        {tab === 'Storage' && <div className="settings-group"><h3>Local storage</h3><div className="settings-storage-box"><div><span><strong>{formatBytes(fileBytes)}</strong> in stored files</span><strong>{fileCount} files</strong></div><div className="storage-categories"><div><span className="dot files" /><span>Files</span><strong>{fileCount}</strong></div><div><span className="dot records" /><span>Storage folder</span><strong>{draft.storageFolder}</strong></div></div></div><div className="security-info"><FontAwesomeIcon icon={faFolderOpen} /><div><strong>Application data directory</strong><p>File contents are stored locally under the app's managed data folder.</p></div></div></div>}
        {tab === 'Backup & Restore' && <div className="settings-group"><h3>Database backup</h3><p className="settings-help">Your SQLite database is stored locally. Backup and restore tools are not yet available; no backup operation is simulated.</p><div className="security-info"><FontAwesomeIcon icon={faCircleInfo} /><div><strong>Manual backups are not implemented yet</strong><p>Continue to keep a separate copy of your application data directory until backup support is added.</p></div></div></div>}
        {tab === 'Privacy & Security' && <div className="settings-group"><h3>Security options</h3><div className="security-info"><FontAwesomeIcon icon={faLock} /><div><strong>Your vault is stored locally</strong><p>Forms, records, settings, and file metadata are stored on this device. Online collection publishing requires the future Node.js service.</p></div></div><button className="settings-action-row" disabled><span><FontAwesomeIcon icon={faKey} /><span><strong>App lock</strong><small>Password lock is not yet implemented.</small></span></span><FontAwesomeIcon icon={faArrowRight} /></button></div>}
        <div className="settings-footer"><span>{isDesktopVault() ? 'Tauri desktop · SQLite' : 'Browser preview · browser storage'}</span><button onClick={() => void onSave(draft)}>Save changes</button></div>
      </section>
    </div>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

function dateBucketKey(timestamp: number, bucket: 'day' | 'month'): string {
  if (!Number.isFinite(timestamp)) return ''
  const options: Intl.DateTimeFormatOptions = bucket === 'month'
    ? { timeZone: 'UTC', year: 'numeric', month: '2-digit' }
    : { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }
  return new Intl.DateTimeFormat('en-CA', options).format(timestamp)
}

function formatUnknownError(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  try {
    const serialized = JSON.stringify(error)
    return serialized && serialized !== '{}' ? serialized : fallback
  } catch {
    return fallback
  }
}

function App() {
  const [activeNav, setActiveNav] = useState('Dashboard')
  const [screen, setScreen] = useState<VaultScreen>('dashboard')
  const [forms, setForms] = useState<VaultForm[]>([])
  const [records, setRecords] = useState<VaultRecord[]>([])
  const [files, setFiles] = useState<VaultFile[]>([])
  const [deletingFileId, setDeletingFileId] = useState('')
  const [onlineCollections, setOnlineCollections] = useState<OnlineCollection[]>([])
  const [folders, setFolders] = useState<string[]>([])
  const [settings, setSettings] = useState<VaultSettings>(defaultSettings)
  const [activities, setActivities] = useState<VaultActivity[]>([])
  const [latestTimetable, setLatestTimetable] = useState<TimetableDocument | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isDesktop, setIsDesktop] = useState(false)
  const [editingForm, setEditingForm] = useState<VaultForm | null>(null)
  const [recordModalOpen, setRecordModalOpen] = useState(false)
  const [newRecordName, setNewRecordName] = useState('')
  const [newRecordForm, setNewRecordForm] = useState('')
  const [newRecordValues, setNewRecordValues] = useState<Record<string, string>>({})
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [dataCollectionOpen, setDataCollectionOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')
  const [actionDialog, setActionDialog] = useState<ActionDialog | null>(null)
  const [actionDialogValue, setActionDialogValue] = useState('')
  const [actionDialogBusy, setActionDialogBusy] = useState(false)

  useEffect(() => {
    let active = true
    void initializeVault()
      .then(async (vault) => {
        if (!active) return
        setForms(vault.forms)
        setRecords(vault.records)
        setFiles(vault.files)
        setOnlineCollections(vault.collections)
        setSettings(vault.settings)
        setActivities(vault.activities)
        const timetableState = await initializeTimetables()
        setLatestTimetable(timetableState.documents[0] ?? null)
        const startupPage = screensByNav[vault.settings.startupPage] ? vault.settings.startupPage : 'Dashboard'
        setActiveNav(startupPage)
        setScreen(screensByNav[startupPage])
        setFolders(await getFolders())
        setIsDesktop(isDesktopVault())
      })
      .catch((error: unknown) => {
        if (active) setLoadError(formatUnknownError(error, 'Could not open the local vault.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const showToast = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2200)
  }

  const trackActivity = async (action: string, detail: string) => {
    try {
      await logActivity(action, detail)
      setActivities((current) => [{
        id: Date.now(),
        action,
        detail,
        createdAt: new Date().toISOString(),
      }, ...current].slice(0, 10))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save activity')
    }
  }

  const openBuilder = (form: VaultForm | null = null) => {
    setEditingForm(form)
    setActiveNav('Forms Manager')
    setScreen('builder')
  }

  const saveForm = async (title: string, description: string, fields: FormField[], category: string) => {
    if (!title.trim()) {
      showToast('Add a form name before saving')
      return
    }

    const form: VaultForm = editingForm
      ? { ...editingForm, title: title.trim(), category, description, fields, updated: new Date().toLocaleString() }
      : {
          id: crypto.randomUUID(),
          title: title.trim(),
          category,
          description,
          fields,
          records: 0,
          updated: new Date().toLocaleString(),
          color: ['blue', 'violet', 'orange', 'green'][forms.length % 4],
        }

    try {
      await persistForm(form)
      setForms((current) => [form, ...current.filter((item) => item.id !== form.id)])
      setScreen('forms')
      setActiveNav('Forms Manager')
      await trackActivity('Form saved', form.title)
      showToast('Form saved to your local vault')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save the form')
    }
  }

  const duplicateForm = async (source: VaultForm) => {
    const duplicate: VaultForm = {
      ...source,
      id: crypto.randomUUID(),
      title: `Copy of ${source.title}`,
      fields: source.fields.map((field) => ({ ...field, id: crypto.randomUUID() })),
      records: 0,
      updated: new Date().toLocaleString(),
    }
    try {
      await persistForm(duplicate)
      setForms((current) => [duplicate, ...current])
      await trackActivity('Form duplicated', duplicate.title)
      showToast(`Created "${duplicate.title}"`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not duplicate the form')
    }
  }

  const deleteForm = async (form: VaultForm) => {
    try {
      await removeForm(form.id)
      setForms((current) => current.filter((item) => item.id !== form.id))
      setRecords((current) => current.filter((record) => record.formId !== form.id))
      setOnlineCollections((current) => current.map((collection) => (
        collection.formId === form.id ? { ...collection, formId: null } : collection
      )))
      await trackActivity('Form deleted', form.title)
      showToast(`"${form.title}" and its records deleted`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not delete the form')
    }
  }

  const requestFormDeletion = (form: VaultForm) => {
    const recordCount = records.filter((record) => record.formId === form.id).length
    setActionDialog({
      kind: 'confirm',
      title: `Delete "${form.title}"?`,
      description: recordCount
        ? `This permanently deletes the form and its ${recordCount} record${recordCount === 1 ? '' : 's'}. Linked collection drafts will remain without this form.`
        : 'This permanently deletes the form. Linked collection drafts will remain without this form.',
      confirmLabel: 'Delete form',
      onConfirm: () => deleteForm(form),
    })
  }

  const saveRecord = async () => {
    if (!newRecordName.trim()) {
      showToast('Enter a record name')
      return
    }
    const selectedForm = forms.find((form) => form.id === newRecordForm)
    if (!selectedForm) {
      showToast('Select a form before saving')
      return
    }
    const missingField = selectedForm.fields.find((field) => field.required && (
      field.kind === 'Checkboxes'
        ? newRecordValues[field.label] !== 'true'
        : !newRecordValues[field.label]?.trim()
    ))
    if (missingField) {
      showToast(`Complete the required field "${missingField.label}"`)
      return
    }
    const record: VaultRecord = {
      id: crypto.randomUUID(),
      name: newRecordName.trim(),
      form: selectedForm.title,
      formId: selectedForm.id,
      date: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date()),
      createdAt: new Date().toISOString(),
      status: 'Complete',
      values: newRecordValues,
    }
    try {
      await persistRecord(record)
      setRecords((current) => [record, ...current])
      setForms((current) => current.map((form) => form.id === selectedForm.id ? { ...form, records: form.records + 1 } : form))
      setRecordModalOpen(false)
      setNewRecordName('')
      setNewRecordValues({})
      await trackActivity('Record added', `${record.name} · ${record.form}`)
      showToast('Record saved to your local vault')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save the record')
    }
  }

  const updateRecord = async (record: VaultRecord): Promise<boolean> => {
    try {
      await persistRecord(record)
      setRecords((current) => current.map((item) => item.id === record.id ? record : item))
      await trackActivity('Record updated', `${record.name} · ${record.form}`)
      showToast('Record changes saved locally')
      return true
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not update the record')
      return false
    }
  }

  const deleteRecord = async (record: VaultRecord) => {
    try {
      await removeRecord(record.id)
      setRecords((current) => current.filter((item) => item.id !== record.id))
      setForms((current) => current.map((form) => form.id === record.formId
        ? { ...form, records: Math.max(0, form.records - 1) }
        : form))
      await trackActivity('Record deleted', `${record.name} · ${record.form}`)
      showToast('Record deleted from your local vault')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not delete the record')
    }
  }

  const requestRecordDeletion = (record: VaultRecord) => {
    setActionDialog({
      kind: 'confirm',
      title: `Delete "${record.name}"?`,
      description: 'This record will be permanently deleted. This cannot be undone.',
      confirmLabel: 'Delete record',
      onConfirm: () => deleteRecord(record),
    })
  }

  const navigate = (label: string) => {
    setActiveNav(label)
    setSidebarOpen(false)
    setScreen(screensByNav[label] ?? 'module')
  }

  const uploadFiles = async (selectedFiles: FileList | null) => {
    if (!selectedFiles?.length) return
    try {
      const added: VaultFile[] = []
      for (const file of Array.from(selectedFiles)) added.push(await saveFile(file))
      setFiles((current) => [...added, ...current])
      await trackActivity('Files uploaded', `${added.length} file${added.length === 1 ? '' : 's'}`)
      showToast(`${added.length} file${added.length === 1 ? '' : 's'} saved locally`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not store the selected files')
    }
  }

  const downloadFile = async (file: VaultFile) => {
    try {
      const bytes = await readVaultFile(file)
      const contents = new Uint8Array(bytes.byteLength)
      contents.set(bytes)
      const url = URL.createObjectURL(new Blob([contents]))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.name
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not download the stored file')
    }
  }

  const deleteFile = async (file: VaultFile) => {
    setDeletingFileId(file.id)
    try {
      await removeVaultFile(file)
      setFiles((current) => current.filter((item) => item.id !== file.id))
      await trackActivity('File deleted', file.name)
      showToast('File and any linked timetable removed from local storage')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not delete the stored file')
    } finally {
      setDeletingFileId('')
    }
  }

  const requestFileDeletion = (file: VaultFile) => {
    setActionDialog({
      kind: 'confirm',
      title: `Delete "${file.name}"?`,
      description: 'This permanently removes the file. If it is a saved timetable source, that timetable and its sessions will also be deleted.',
      confirmLabel: 'Delete file',
      onConfirm: () => deleteFile(file),
    })
  }

  const createFolderHandler = async () => {
    setActionDialogValue('')
    setActionDialog({
      kind: 'prompt',
      title: 'Create a folder',
      description: 'Choose a name for your new local folder.',
      label: 'Folder name',
      placeholder: 'Enter a folder name',
      confirmLabel: 'Create folder',
      onConfirm: async (value) => {
        const folderName = value.trim()
        try {
          await createFolder(folderName)
          setFolders((current) => [...new Set([...current, folderName])])
          await trackActivity('Folder created', folderName)
          showToast(`Folder "${folderName}" created`)
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not create folder')
        }
      },
    })
  }

  const createCollection = async () => {
    setActionDialogValue('')
    setActionDialog({
      kind: 'prompt',
      title: 'New collection draft',
      description: 'Name your local online collection draft.',
      label: 'Collection name',
      placeholder: 'Enter a collection name',
      confirmLabel: 'Create draft',
      onConfirm: async (value) => {
        const collection: OnlineCollection = {
          id: crypto.randomUUID(),
          name: value.trim(),
          formId: null,
          status: 'Draft',
          submissions: 0,
          updated: new Date().toLocaleString(),
          color: ['blue', 'violet', 'orange'][onlineCollections.length % 3],
        }
        try {
          await saveCollection(collection)
          setOnlineCollections((current) => [collection, ...current])
          await trackActivity('Collection draft created', collection.name)
          showToast('Collection draft saved locally')
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not save collection draft')
        }
      },
    })
  }

  const openRecordModal = () => {
    if (forms.length === 0) {
      showToast('Create a form before adding records')
      return
    }
    setNewRecordForm(forms[0].id)
    setNewRecordName('')
    setNewRecordValues({})
    setRecordModalOpen(true)
  }

  const importWorkbook = async (file: File, sheet: string) => {
    const data = await readSpreadsheet(file, sheet)
    if (data.headers.length === 0) throw new Error('The selected worksheet has no header row.')
    if (data.rows.length > 10000) throw new Error('Import is limited to 10,000 rows per worksheet.')
    const form: VaultForm = {
      id: crypto.randomUUID(),
      title: file.name.replace(/\.[^.]+$/, ''),
      category: 'Imported',
      description: `Imported from ${file.name} · ${sheet}`,
      fields: data.headers.map((header, index) => ({
        id: crypto.randomUUID(),
        label: header || `Column ${index + 1}`,
        kind: 'Short text',
        required: false,
      })),
      records: data.rows.length,
      updated: new Date().toLocaleString(),
      color: 'green',
    }
    const importedRecords = data.rows.map((row, index): VaultRecord => {
      const values = Object.fromEntries(form.fields.map((field, fieldIndex) => [field.label, row[fieldIndex] ?? '']))
      return {
        id: crypto.randomUUID(),
        name: values[form.fields[0].label] || `Imported row ${index + 1}`,
        form: form.title,
        formId: form.id,
        date: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date()),
        createdAt: new Date().toISOString(),
        status: 'Complete',
        values,
      }
    })

    await persistForm(form)
    for (const record of importedRecords) await persistRecord(record)
    const workbookFile = await saveFile(file)
    setForms((current) => [form, ...current])
    setRecords((current) => [...importedRecords, ...current])
    setFiles((current) => [workbookFile, ...current])
    await trackActivity('Spreadsheet imported', `${importedRecords.length} rows · ${file.name}`)
    showToast(`Imported ${importedRecords.length} records into "${form.title}"`)
  }

  const saveSettingsHandler = async (updated: VaultSettings) => {
    try {
      await persistSettings(updated)
      setSettings(updated)
      showToast('Settings saved to your local vault')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save settings')
    }
  }

  const storedBytes = files.reduce((total, file) => total + file.sizeBytes, 0)
  const dashboardStats = [
    { label: 'Form fields', value: forms.reduce((total, form) => total + form.fields.length, 0).toLocaleString(), change: `${forms.length} forms`, icon: faSliders, tone: 'blue' },
    { label: 'Records', value: records.length.toLocaleString(), change: `${records.filter((record) => record.status === 'Complete').length} complete`, icon: faDatabase, tone: 'violet' },
    { label: 'Attachments', value: files.length.toLocaleString(), change: formatBytes(storedBytes), icon: faPaperclip, tone: 'orange' },
  ]

  if (loading) {
    return <main className="app-loading">Opening your local vault...</main>
  }

  if (loadError) {
    return <main className="app-error"><FontAwesomeIcon icon={faCircleInfo} /><h1>Could not open your vault</h1><p>{loadError}</p><button className="primary-button" onClick={() => window.location.reload()}>Retry</button></main>
  }

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''} ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><FontAwesomeIcon icon={faShieldHalved} /></div>
          <div>
            <strong>My Local Vault</strong>
            <span>Personal Data Hub</span>
          </div>
          <button
            className="collapse-sidebar"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
          >
            <FontAwesomeIcon icon={faBars} />
          </button>
          <button className="close-sidebar" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          {navItems.map((item) => (
            item.label === 'Dashboard' ? (
              <Fragment key={item.label}>
                <button
                  className={`nav-item ${activeNav === item.label ? 'active' : ''}`}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  onClick={() => navigate(item.label)}
                >
                  <FontAwesomeIcon icon={item.icon} />
                  <span>{item.label}</span>
                </button>
                <div className="nav-section-label">DATA COLLECTION</div>
                <div className="nav-entry">
                  <button
                    className={`nav-item data-collection-toggle ${['Records', 'Views', 'Attachments', 'Forms', 'Import / Export'].includes(activeNav) ? 'active-parent' : ''}`}
                    aria-expanded={dataCollectionOpen}
                    onClick={() => setDataCollectionOpen((open) => !open)}
                  >
                    <FontAwesomeIcon icon={faDatabase} />
                    <span>Data Collection</span>
                    <FontAwesomeIcon className="nav-chevron" icon={dataCollectionOpen ? faChevronDown : faChevronRight} />
                  </button>
                  {dataCollectionOpen && <div className="nav-submenu">
                    {[
                      { label: 'Records', icon: faDatabase },
                      { label: 'Views', icon: faEye },
                      { label: 'Attachments', icon: faPaperclip },
                      { label: 'Forms', icon: faListCheck },
                      { label: 'Import / Export', icon: faTable },
                    ].map((item) => (
                      <button key={item.label} className={`nav-subitem ${activeNav === item.label ? 'active' : ''}`} onClick={() => navigate(item.label)}>
                        <FontAwesomeIcon icon={item.icon} />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>}
                </div>
              </Fragment>
            ) : (
              <button
                key={item.label}
                className={`nav-item ${activeNav === item.label ? 'active' : ''}`}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                onClick={() => navigate(item.label)}
              >
                <FontAwesomeIcon icon={item.icon} />
                <span>{item.label}</span>
              </button>
            )
          ))}
        </nav>

        <button className={`nav-item settings ${activeNav === 'Settings & Backup' ? 'active' : ''}`} onClick={() => navigate('Settings & Backup')}>
          <FontAwesomeIcon icon={faGear} />
          <span>Settings &amp; Backup</span>
        </button>

        <div className="storage-mini">
          <div className="storage-mini-head">
            <span>{isDesktop ? 'Desktop vault' : 'Browser vault'}</span>
            <strong>{files.length}</strong>
          </div>
          <div className="progress-track"><span style={{ width: `${Math.min(files.length * 5, 100)}%` }} /></div>
          <small>{formatBytes(storedBytes)} stored locally</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
            <FontAwesomeIcon icon={faBars} />
          </button>

          <label className="global-search">
            <FontAwesomeIcon icon={faMagnifyingGlass} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search forms, records, and files..."
            />
            <kbd>Ctrl K</kbd>
          </label>

          <div className="topbar-actions">
            <button className="icon-button notification" disabled aria-label="Notifications unavailable">
              <FontAwesomeIcon icon={faBell} />
              <span />
            </button>
            <div className="storage-status">
              <FontAwesomeIcon icon={faDatabase} />
              <span>{isDesktop ? 'SQLite · offline' : 'Browser storage'}</span>
            </div>
          </div>
        </header>

        <div className="workspace">
          {screen !== 'builder' && <section className="page-heading">
            <div>
              <p className="eyebrow">{screen === 'dashboard' ? 'OVERVIEW' : screen === 'settings' ? 'PREFERENCES' : screen === 'reports' ? 'INSIGHTS' : 'MY LOCAL VAULT'}</p>
              <h1>{activeNav}</h1>
              <p>{screen === 'dashboard' ? 'Here is what is happening in your vault today.' : screen === 'forms' ? 'Create, organize, and manage your custom forms.' : screen === 'records' ? 'View and manage all records stored in your vault.' : screen === 'files' ? 'Browse, organize, and manage your local files.' : screen === 'excel' ? 'Import spreadsheet data and export records.' : screen === 'timetable' ? 'Import, filter, edit and export weekly timetables offline.' : screen === 'online' ? 'Create local collection drafts. Publishing requires the future online service.' : screen === 'link-import' ? 'Bring online collection submissions into your local vault.' : screen === 'reports' ? 'Understand the information stored in your vault.' : screen === 'settings' ? 'Configure your app, storage, and data preferences.' : 'Manage this area of your local vault.'}</p>
            </div>
            {['forms', 'records', 'files', 'online'].includes(screen) && <button className="primary-button" onClick={() => {
              if (screen === 'forms') openBuilder()
              else if (screen === 'records') openRecordModal()
              else if (screen === 'files') document.getElementById('file-upload-input')?.click()
              else if (screen === 'online') createCollection()
              else openBuilder()
            }}>
              <FontAwesomeIcon icon={faPlus} />
              {screen === 'forms' ? 'Create Form' : screen === 'records' ? 'Add Record' : screen === 'files' ? 'Upload Files' : screen === 'online' ? 'New Draft' : 'Create New'}
            </button>}
          </section>}

          {screen === 'dashboard' ? (
            <>
              <section className="stats-grid" aria-label="Vault summary">
                {dashboardStats.map((stat) => (
                  <article className="stat-card" key={stat.label}>
                    <div className={`stat-icon ${stat.tone}`}>
                      <FontAwesomeIcon icon={stat.icon} />
                    </div>
                    <div className="stat-copy">
                      <span>{stat.label}</span>
                      <strong>{stat.value}</strong>
                      <small>
                        {stat.change}
                      </small>
                    </div>
                  </article>
                ))}
              </section>
              <section className="panel data-collection-dashboard">
                <div className="panel-heading">
                  <div><h2>Data Collection</h2><p>Manage the structure and contents of your local data.</p></div>
                </div>
                {latestTimetable && (
                  <button className="dashboard-latest-timetable" onClick={() => navigate('Timetable Organizer')}>
                    <span className="action-icon blue"><FontAwesomeIcon icon={faCalendarDays} /></span>
                    <span><small>Latest saved timetable</small><strong>{latestTimetable.title}</strong><em>{latestTimetable.sessions.length} sessions · {latestTimetable.semester || 'No semester specified'}</em></span>
                    <FontAwesomeIcon className="data-link-arrow" icon={faArrowRight} />
                  </button>
                )}
                <div className="data-collection-grid">
                  {[
                    { label: 'Records', icon: faDatabase, detail: 'Browse collected records' },
                    { label: 'Views', icon: faEye, detail: 'Create information views' },
                    { label: 'Attachments', icon: faPaperclip, detail: 'Manage attached files' },
                    { label: 'Forms', icon: faListCheck, detail: 'Build and organize forms' },
                    { label: 'Import / Export', icon: faTable, detail: 'Move data in or out' },
                  ].map((item) => (
                    <button key={item.label} onClick={() => navigate(item.label)}>
                      <span className="action-icon blue"><FontAwesomeIcon icon={item.icon} /></span>
                      <span><strong>{item.label}</strong><small>{item.detail}</small></span>
                      <FontAwesomeIcon className="data-link-arrow" icon={faArrowRight} />
                    </button>
                  ))}
                </div>
              </section>
            </>
          ) : screen === 'forms' ? (
            <FormsManager
              forms={forms}
              search={search}
              onSearch={setSearch}
              onEdit={openBuilder}
              onDuplicate={duplicateForm}
              onDelete={requestFormDeletion}
            />
          ) : screen === 'builder' ? (
            <FormBuilder
              key={editingForm?.id ?? 'new'}
              form={editingForm}
              onBack={() => setScreen('forms')}
              onSave={saveForm}
            />
          ) : screen === 'records' ? (
            <RecordsManager
              records={records}
              forms={forms}
              onExport={() => void exportSpreadsheet(['Record ID', 'Name', 'Form', 'Status', 'Date'], records.map((record) => [record.id, record.name, record.form, record.status, record.date]), 'my-local-vault-records.xlsx')}
              onSave={updateRecord}
              onDelete={requestRecordDeletion}
            />
          ) : screen === 'files' ? (
            <FilesManager
              files={files}
              folders={folders}
              onCreateFolder={createFolderHandler}
              onDownload={downloadFile}
              onDelete={requestFileDeletion}
              deletingFileId={deletingFileId}
            />
          ) : screen === 'excel' ? (
            <ExcelCenter forms={forms} records={records} files={files} onImport={importWorkbook} showToast={showToast} />
          ) : screen === 'timetable' ? (
            <Suspense fallback={<div className="app-loading">Loading Timetable Organizer...</div>}><TimetableOrganizer /></Suspense>
          ) : screen === 'online' ? (
            <OnlineCollections items={onlineCollections} />
          ) : screen === 'link-import' ? (
            <LinkImportation />
          ) : screen === 'reports' ? (
            <ReportsDashboard forms={forms} records={records} files={files} collections={onlineCollections} activities={activities} />
          ) : screen === 'settings' ? (
            <SettingsDashboard initialSettings={settings} fileCount={files.length} fileBytes={storedBytes} onSave={saveSettingsHandler} />
          ) : (
            <section className="module-preview panel">
              <div className="preview-icon"><FontAwesomeIcon icon={faFileLines} /></div>
              <h2>{activeNav}</h2>
              <p>This module is ready for the next implementation stage.</p>
              <button className="primary-button" onClick={() => {
                setActiveNav('Dashboard')
                setScreen('dashboard')
              }}>
                Back to Dashboard
              </button>
            </section>
          )}
        </div>
      </main>

      {recordModalOpen && <div className="modal-backdrop" role="presentation" onClick={() => setRecordModalOpen(false)}>
        <section className="record-modal panel" role="dialog" aria-modal="true" aria-labelledby="record-modal-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-heading"><div><h2 id="record-modal-title">Add a record</h2><p>Choose a form and enter a record name.</p></div><button onClick={() => setRecordModalOpen(false)} aria-label="Close dialog"><FontAwesomeIcon icon={faClose} /></button></div>
          <label>Form<select value={newRecordForm} onChange={(event) => setNewRecordForm(event.target.value)}>{forms.map((form) => <option key={form.id} value={form.id}>{form.title}</option>)}</select></label>
          <label>Record name<input value={newRecordName} onChange={(event) => setNewRecordName(event.target.value)} placeholder="Enter a name" autoFocus /></label>
          {forms.find((form) => form.id === newRecordForm)?.fields.map((field) => <label key={field.id}>{field.label}{field.required && ' *'}<FieldValueInput field={field} value={newRecordValues[field.label] ?? ''} onChange={(value) => setNewRecordValues((current) => ({ ...current, [field.label]: value }))} /></label>)}
          <div className="modal-actions"><button className="secondary-button" onClick={() => setRecordModalOpen(false)}>Cancel</button><button className="primary-button" onClick={() => void saveRecord()} disabled={!forms.length}><FontAwesomeIcon icon={faPlus} /> Add Record</button></div>
        </section>
      </div>}
      {actionDialog && <div className="modal-backdrop" role="presentation" onClick={() => {
        if (!actionDialogBusy) {
          setActionDialog(null)
          setActionDialogValue('')
        }
      }}>
        <form
          className="record-modal panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="action-dialog-title"
          aria-describedby="action-dialog-description"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !actionDialogBusy) {
              setActionDialog(null)
              setActionDialogValue('')
            }
          }}
          onSubmit={(event) => {
            event.preventDefault()
            if (actionDialogBusy || !actionDialog) return
            setActionDialogBusy(true)
            const currentDialog = actionDialog
            void (async () => {
              try {
                if (currentDialog.kind === 'prompt') await currentDialog.onConfirm(actionDialogValue.trim())
                else await currentDialog.onConfirm()
                setActionDialog(null)
                setActionDialogValue('')
              } finally {
                setActionDialogBusy(false)
              }
            })()
          }}
        >
          <div className="modal-heading">
            <div><h2 id="action-dialog-title">{actionDialog.title}</h2><p id="action-dialog-description">{actionDialog.description}</p></div>
            <button type="button" onClick={() => {
              if (!actionDialogBusy) {
                setActionDialog(null)
                setActionDialogValue('')
              }
            }} aria-label="Close dialog"><FontAwesomeIcon icon={faClose} /></button>
          </div>
          {actionDialog.kind === 'prompt' && <label>{actionDialog.label}<input value={actionDialogValue} onChange={(event) => setActionDialogValue(event.target.value)} placeholder={actionDialog.placeholder} autoFocus /></label>}
          <div className="modal-actions">
            <button className="secondary-button" type="button" autoFocus disabled={actionDialogBusy} onClick={() => {
              setActionDialog(null)
              setActionDialogValue('')
            }}>Cancel</button>
            <button className={actionDialog.kind === 'confirm' ? 'danger-button' : 'primary-button'} type="submit" disabled={actionDialogBusy || (actionDialog.kind === 'prompt' && !actionDialogValue.trim())}>
              <FontAwesomeIcon icon={actionDialog.kind === 'confirm' ? faTrash : faPlus} />
              {actionDialogBusy ? 'Working...' : actionDialog.confirmLabel}
            </button>
          </div>
        </form>
      </div>}
      <input id="file-upload-input" className="hidden-file-input" type="file" multiple onChange={(event) => {
        void uploadFiles(event.currentTarget.files)
        event.currentTarget.value = ''
      }} />

      {toast && <div className="toast"><FontAwesomeIcon icon={faCircleCheck} /> {toast}</div>}
    </div>
  )
}

export default App
