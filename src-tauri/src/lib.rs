#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let migrations = vec![
    tauri_plugin_sql::Migration {
      version: 1,
      description: "create_forms",
      sql: "CREATE TABLE IF NOT EXISTS forms (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        description TEXT NOT NULL DEFAULT '',
        fields_json TEXT NOT NULL DEFAULT '[]',
        color TEXT NOT NULL DEFAULT 'blue',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 2,
      description: "create_records",
      sql: "CREATE TABLE IF NOT EXISTS records (
        id TEXT PRIMARY KEY NOT NULL,
        form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Complete',
        values_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 3,
      description: "create_files",
      sql: "CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        folder TEXT NOT NULL DEFAULT 'Uploads',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        stored_path TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 4,
      description: "create_collections",
      sql: "CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        form_id TEXT REFERENCES forms(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'Draft',
        submissions INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 5,
      description: "create_settings",
      sql: "CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 6,
      description: "create_activity",
      sql: "CREATE TABLE IF NOT EXISTS activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 7,
      description: "create_folders",
      sql: "CREATE TABLE IF NOT EXISTS folders (
        name TEXT PRIMARY KEY NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 8,
      description: "create_timetable_organizer",
      sql: "CREATE TABLE IF NOT EXISTS timetable_documents (
        id TEXT PRIMARY KEY NOT NULL,
        file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        title TEXT NOT NULL,
        semester TEXT NOT NULL DEFAULT '',
        imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS timetable_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES timetable_documents(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        course_code TEXT NOT NULL,
        course_name TEXT NOT NULL DEFAULT '',
        venue TEXT NOT NULL DEFAULT '',
        lecturer TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS timetable_sessions_document_idx ON timetable_sessions(document_id);
      CREATE TABLE IF NOT EXISTS timetable_profiles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE,
        course_codes_json TEXT NOT NULL DEFAULT '[]',
        day TEXT NOT NULL DEFAULT '',
        from_time TEXT NOT NULL DEFAULT '',
        to_time TEXT NOT NULL DEFAULT '',
        lecturer TEXT NOT NULL DEFAULT ''
      );",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
    tauri_plugin_sql::Migration {
      version: 9,
      description: "add_venue_recognition",
      sql: "CREATE TABLE IF NOT EXISTS venues (
        id TEXT PRIMARY KEY NOT NULL,
        canonical_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        aliases_json TEXT NOT NULL DEFAULT '[]',
        capacity INTEGER,
        description TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1
      );
      ALTER TABLE timetable_sessions ADD COLUMN date TEXT NOT NULL DEFAULT '';
      ALTER TABLE timetable_sessions ADD COLUMN venue_status TEXT NOT NULL DEFAULT 'Needs Review';
      ALTER TABLE timetable_sessions ADD COLUMN venue_candidates_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE timetable_sessions ADD COLUMN source_reference TEXT NOT NULL DEFAULT '';
      ALTER TABLE timetable_sessions ADD COLUMN source_text TEXT NOT NULL DEFAULT '';
      CREATE TABLE IF NOT EXISTS timetable_venue_reviews (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES timetable_documents(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        date TEXT NOT NULL DEFAULT '',
        start_time TEXT NOT NULL DEFAULT '',
        end_time TEXT NOT NULL DEFAULT '',
        course_codes_json TEXT NOT NULL DEFAULT '[]',
        candidates_json TEXT NOT NULL DEFAULT '[]',
        source_reference TEXT NOT NULL,
        source_text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Needs Review'
      );
      CREATE INDEX IF NOT EXISTS timetable_venue_reviews_document_idx ON timetable_venue_reviews(document_id);",
      kind: tauri_plugin_sql::MigrationKind::Up,
    },
  ];

  tauri::Builder::default()
    .plugin(
      tauri_plugin_sql::Builder::default()
        .add_migrations("sqlite:my_local_vault.db", migrations)
        .build(),
    )
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
