# MY LOCAL VAULT
## Project Description & Development Guidelines

**Project Name:** My Local Vault  
**Version:** 1.0.0  
**Application Type:** Offline-first Desktop Application  
**Development Stage:** Offline-first desktop MVP (local persistence in progress)

---

# 1. PROJECT OVERVIEW

My Local Vault ni desktop application inayolenga kumpa mtumiaji sehemu moja ya kuhifadhi, kupanga, kusimamia na kurejesha taarifa zake za aina mbalimbali kwa njia ya kidigitali.

Mfumo utaruhusu mtumiaji:

- Kutengeneza na kujaza custom forms.
- Kuhifadhi taarifa na records mbalimbali.
- Kupakia na kusimamia mafaili.
- Ku-import na kusoma Excel files.
- Kutengeneza online forms na kukusanya taarifa kutoka kwa watu wengine.
- Ku-import taarifa zilizokusanywa online kwenda kwenye local database.
- Kutengeneza reports na kufanya data export.
- Kufanya backup ya taarifa na mafaili.

Mfumo hautafungiwa kwenye matumizi maalumu kama biashara, elimu au personal records. Mtumiaji ataamua mwenyewe aina ya taarifa anazotaka kuhifadhi na namna ya kuzipanga.

# 2. APPLICATION ARCHITECTURE

Application itatumia architecture ifuatayo:

| Component | Technology |
|---|---|
| Desktop Framework | Tauri 2 |
| Frontend | React + TypeScript |
| Database | SQLite |
| Database Integration | Tauri SQL Plugin |
| File Storage | Local File System |
| Excel Processing | ExcelJS (XLSX) + CSV parser |
| Online Server (future) | Node.js |
| UI Styling | CSS |

### Architecture Flow

React + TypeScript (Frontend)  
↓  
Tauri 2 Runtime  
├── SQLite via Tauri SQL Plugin  
└── Application data directory for local files

Tauri itatumika kama desktop runtime na native integration. Business logic ya local vault inaendeshwa kwenye frontend na Tauri plugins; hakuna Node.js local API wala PostgreSQL kwenye desktop MVP. Node.js itaongezwa baadaye kwa hosted online collections pekee.

SQLite itahifadhi form definitions, records, file metadata, collections drafts, settings na activity. Mafaili halisi yatahifadhiwa kwenye application data directory. Browser storage ni fallback kwa development preview tu; desktop app hutumia SQLite na local filesystem.

# 3. MAIN APPLICATION MODULES

## 3.1 Dashboard

Hii ndiyo homepage ya application.

Itaonyesha:

- Total Forms.
- Total Records.
- Total Files.
- Active Online Collections.
- Quick Actions.
- Recent Activities.
- Storage Overview.
- Online Collections Overview.

Dashboard itatoa muhtasari wa shughuli zote za mfumo.

## 3.2 Forms Manager

Module hii itasimamia forms zote zilizopo kwenye mfumo.

Features:

- View All Forms.
- Create New Form.
- Edit Form.
- Duplicate Form.
- Delete Form.
- Search Forms.
- Categorize Forms.
- View Form Records.

Forms zitaweza kutengenezwa kwa njia mbili:

**Method A: Build From Scratch**

Mtumiaji atatengeneza form kwa kuongeza fields mwenyewe.

Supported field types:

- Short Text.
- Long Text.
- Number.
- Date.
- Email.
- Phone Number.
- Dropdown.
- Radio Buttons.
- Checkboxes.
- File Upload.
- Multiple File Upload.
- Table / Repeating Fields.

**Method B: Generate From Excel**

Mtumiaji ata-upload Excel workbook. Mfumo utasoma worksheets na column headings, kisha utaruhusu kutengeneza form kutokana na muundo wa Excel.

## 3.3 Records Manager

Hii itasimamia taarifa zote zilizojazwa kwenye forms.

Features:

- View All Records.
- Filter Records.
- Search Records.
- Edit Records.
- Delete Records.
- View Record Details.
- View Attached Files.
- Export Records.

Kila record itaunganishwa na form husika.

## 3.4 Files Manager

Sehemu ya kusimamia mafaili yote yaliyohifadhiwa kwenye computer.

Supported formats:

- PDF.
- DOC / DOCX.
- XLS / XLSX.
- CSV.
- JPG / JPEG.
- PNG.
- WEBP.
- ZIP.
- TXT.
- Other supported file types.

Features:

- Upload Files.
- Create Folders.
- Organize Files.
- Rename Files.
- Move Files.
- Delete uploaded files one at a time; storage totals update immediately, and deleting a timetable source also removes its saved timetable and sessions after confirmation.
- Preview Supported Files.
- Search Files.
- Attach Files to Records.

Database itahifadhi file metadata na file paths. Mafaili yenyewe yatabaki kwenye local storage.

## 3.5 Excel Center

Module hii itashughulikia Excel importation na exportation.

Import features:

- Upload XLSX.
- Read Multiple Worksheets.
- Preview Rows and Columns.
- Column Mapping.
- Data Validation.
- Duplicate Detection.
- Selective Row Import.
- Import Complete Workbook.

Export features:

- Export Records to XLSX.
- Select Worksheets.
- Select Columns.
- Export Filtered Records.

Original uploaded Excel file itahifadhiwa bila kubadilishwa.

## 3.6 Online Collections (future server integration)

Kwa sasa module hii inaruhusu kuhifadhi collection drafts locally pekee. Publishing, public links na submissions vinahitaji hosted Node.js service ambayo bado haijatekelezwa.

Online collection itakuwa na mfumo wa links tatu:

**A. Main Collection Link**

Hii ndiyo link kuu ya collection inayosimamia form husika na kuhusisha links zake.

**B. Public Submission Link**

Hii itatumwa kwa washiriki. Kila mshiriki ataweza kufungua form, kujaza taarifa zake na kupakia attachments.

Washiriki hawataweza kuona taarifa zilizojazwa na watu wengine.

**C. Owner Data Access Link**

Hii itakuwa sehemu salama ya mmiliki kupata submissions zote na attachments zake.

Mmiliki pekee mwenye ruhusa ataweza kuona records zote za collection.

Online forms zitakuwa na uwezo wa:

- Create Online Form.
- Publish Form.
- Generate Collection Links.
- Copy Submission Link.
- Manage Collection.
- View Total Submissions.
- View Individual Submissions.
- Download Attachments.
- Close Collection.

Online collection itahitaji hosted online infrastructure katika implementation ya baadaye.

## 3.7 Link Importation (planned)

Module hii itaruhusu mtumiaji kuingiza data kutoka kwenye online collections kwenda kwenye local system.

Mtumiaji ataingiza Owner Data Access Link au connection credentials zinazohitajika.

Mfumo utaweza:

- Validate Link.
- Connect to Collection.
- Retrieve Available Submissions.
- Preview Records.
- Import Records.
- Retrieve Attachments.
- Detect Previously Imported Records.
- Display Import History.

Kila submission itakuwa na unique identifier ili kuzuia duplicate imports.

Taarifa zilizokwishaingizwa zitabaki kwenye local database na zitaendelea kupatikana bila internet.

## 3.8 Reports

Module hii itatoa muhtasari wa taarifa zilizohifadhiwa.

Features:

- Records Summary.
- Forms Summary.
- File Summary.
- Collection Submissions Summary.
- Custom Filters.
- Export PDF.
- Export Excel.

## 3.9 Settings & Backup

Features:

- Application Settings.
- Storage Management.
- Database Backup.
- Database Restore.
- Files Backup.
- Backup Location.
- Application Information.

## 3.10 Timetable Organizer

Module hii inasoma na kupanga ratiba za masomo bila kuhitaji internet. Nyaraka za asili hubaki kwenye Files Manager; ratiba zilizohifadhiwa huwekwa kwenye SQLite ya desktop au browser storage kwenye preview.

Features:

- Import XLSX, DOCX na PDF; matrix zenye siku kwenye rows au vyumba kwenye rows (siku ikiwa heading ya jedwali) na vipindi kwenye columns hutambuliwa. Safu tupu ya BREAK inayokosekana kwenye baadhi ya rows za DOCX hurudishwa kwenye nafasi yake, na saa zisizo na AM/PM hufasiriwa kwa mpangilio wa vipindi. PDF scanned hutumia bundled English OCR model offline.
- Extract day, time, course code, course name, venue na lecturer inapowezekana; room codes zilizoandikwa ndani ya cell pamoja na course hutambuliwa hata bila venue column.
- Venue Dictionary ya local inaruhusu canonical names, aliases na capacity ya hiari; entries zinaweza kuongezwa, kuhaririwa, kufutwa, ku-importiwa JSON/CSV na ku-exportiwa JSON. Hakuna venue names wala capacities zinazobuniwa au kuwekwa kwa taasisi bila data ya mtumiaji.
- Venue Extraction Review huhifadhi source-cell text na reference, huonyesha majina yasiyotambulika, na huweka venue-only au venue/course association yenye utata kwenye review bila kubashiri course. Mtumiaji anaweza kuassociate na course, kurekebisha venue, au ku-confirm/manual-verify kwa uwazi.
- Matrix parser hutambua venue continuation kwa lines nyingi, pool marker kama `(SCCM)`, bare venue names, comma/separator rules, na comma/slash-linked course sharing. Uhusiano usio wazi unaenda Needs Review; no venue-to-course assignment is invented.
- Kufuta venue kwenye dictionary hakufuti source text ya timetable; majina yanayohusiana huonyeshwa kama yasiyotambulika na yanaweza kuongezwa tena.
- Sessions za zamani za mchana zilizohifadhi mwisho kama `00:00` kutokana na chanzo kuandika `12:00 AM` husahihishwa kuwa noon zinapofunguliwa; hifadhi timetable ili kuhifadhi marekebisho.
- Sahihisha sessions kwa mkono au ramani columns za nyaraka zisizotambulika.
- Orodhesha course codes zote zilizopatikana na uchague moja au zaidi kuchuja ratiba; pia chuja kwa siku, muda na lecturer.
- Angalia weekly timetable na arifa za sessions zinazopishana.
- Hifadhi timetable na marekebisho kwenye device; hifadhi pia matokeo ya filters kama timetable tofauti bila kubadilisha ratiba ya chanzo. Badilisha rangi, ukubwa wa maandishi na mwelekeo wa kurasa.
- Export PDF yenye vichwa vya kurasa, muhtasari wa filters, jedwali la kozi kwa siku na namba za kurasa; au print timetable.
- Hifadhi timetable documents na sessions kwenye device; preferences za muonekano huhifadhiwa pia.

# 4. DATA ORGANIZATION

Mfumo utatofautisha vitu vitatu muhimu:

**Forms:** Miundo ya maswali na fields.

**Records:** Taarifa zilizojazwa kwenye forms.

**Files:** Nyaraka na attachments zinazohusishwa na records au kuhifadhiwa independently.

Form moja inaweza kuwa na records nyingi. Record moja inaweza kuwa na attachments nyingi.

# 5. UI/UX DESIGN GUIDELINES

Application itakuwa na muonekano wa kisasa, safi na wa kitaalamu.

### General Design

- Desktop-first interface.
- Light theme as default.
- Dark theme support.
- Dark navy sidebar.
- White/light workspace.
- Blue primary accent color.
- Rounded cards and panels.
- Consistent icon system.
- Clear typography.
- Responsive desktop layouts.
- Consistent spacing and component styles.

### Main Navigation

Sidebar itakuwa na:

1. Dashboard.
2. Forms Manager.
3. Records Manager.
4. Files Manager.
5. Excel Center.
6. Online Collections.
7. Link Importation.
8. Reports.
9. Settings & Backup.

Top navigation itakuwa na:

- Global Search.
- Notifications.
- User Profile.
- Account Menu.

# 6. CURRENT DEVELOPMENT STATUS

Application sasa ina Tauri 2 desktop scaffold na SQLite migrations kupitia Tauri SQL Plugin. Local forms, records, collection drafts, settings na activity huhifadhiwa kwenye SQLite; browser preview hutumia localStorage na IndexedDB. Uploaded files huwekwa kwenye application data directory kwenye desktop, na Excel Center inasoma XLSX/CSV na kutoa XLSX.

Import ya spreadsheet imewekewa kikomo cha 25 MB na rows 10,000. Legacy `.xls` haijaungwa mkono. Reports hutumia data ya local vault.

Hizi bado hazijatekelezwa na hazipaswi kuonyeshwa kama zinafanya kazi: online publishing/submission server, link-based import, database/files backup na restore, app lock, dark theme, na full file management (rename/move/delete/attachments). Buttons za features hizi zinapaswa kuzimwa au kuonyesha wazi kuwa hazijapatikana badala ya kuigiza mafanikio.

Settings zinahifadhiwa locally; baadhi ya preferences bado hazibadilishi tabia ya UI mpaka feature yake itakapotekelezwa.

# 7. DEVELOPMENT ORDER

Implementation itaendelea kwa mpangilio huu:

1. Main Dashboard.
2. Forms Manager.
3. Custom Form Builder.
4. Form Filling Interface.
5. Records Manager.
6. Record Details.
7. Files Manager.
8. Excel Center.
9. Online Collections.
10. Online Form Builder.
11. Link Importation.
12. Reports.
13. Settings & Backup.

Kila module itakuwa na muonekano unaofanana na design system ya application nzima.

# 8. CORE PROJECT PRINCIPLE

My Local Vault is an offline-first, general-purpose information management system.

The user owns and controls their local information. Online functionality is an additional capability for collecting information remotely, while the primary storage and management environment remains the user's local computer.

**Organize. Collect. Manage. Your Data. Your Control.**
