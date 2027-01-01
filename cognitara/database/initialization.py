import sqlite3
import logging

logger = logging.getLogger("cognitara.database")

_CHECKED_DBS = set()

def ensure_deadline_columns(conn):
    """
    Ensures state, timing, heartbeat, and audit columns exist in scores and ce_attempts tables.
    Non-destructive; does not delete historical records.
    """
    global _CHECKED_DBS
    # Identify database file path from PRAGMA database_list
    try:
        db_file = conn.execute("PRAGMA database_list;").fetchone()[2] or ":memory:"
    except Exception:
        db_file = "unknown"
        
    if db_file in _CHECKED_DBS:
        return
    try:
        cur = conn.cursor()
        cur.execute("PRAGMA table_info(scores);")
        scores_cols = {c[1] for c in cur.fetchall()}
        new_scores_cols = [
            ("authoritative_deadline", "DATETIME"),
            ("session_key", "TEXT"),
            ("last_heartbeat", "TIMESTAMP"),
            ("max_warnings", "INTEGER DEFAULT 5"),
            ("time_adjust_delta", "INTEGER DEFAULT 0"),
            ("time_adjusted_at", "DATETIME"),
            ("tab_closed", "INTEGER DEFAULT 0"),
            ("pause_reason", "TEXT")
        ]
        for col_name, col_type in new_scores_cols:
            if col_name not in scores_cols:
                conn.execute(f"ALTER TABLE scores ADD COLUMN {col_name} {col_type};")
        # Heal legacy scores rows where in_progress defaulted to submitted=1 or online merge wrote status='submitted'
        if "submitted" in scores_cols and "status" in scores_cols:
            conn.execute("UPDATE scores SET submitted = 0 WHERE status = 'in_progress' AND COALESCE(submitted, 1) != 0;")
            conn.execute("UPDATE scores SET status = 'completed', submitted = 1 WHERE status = 'submitted';")
        conn.commit()

        cur.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='uq_scores_student_exam_in_progress';")
        if not cur.fetchone():
            cur.execute("""
                SELECT 1 FROM scores
                WHERE status = 'in_progress'
                GROUP BY student_id, exam_id
                HAVING COUNT(*) > 1
                LIMIT 1;
            """)
            if cur.fetchone() is None:
                conn.execute("""
                    CREATE UNIQUE INDEX IF NOT EXISTS uq_scores_student_exam_in_progress
                    ON scores(student_id, exam_id)
                    WHERE status = 'in_progress';
                """)
                conn.commit()

        cur.execute("PRAGMA table_info(ce_attempts);")
        ce_cols = {c[1] for c in cur.fetchall()}
        new_ce_cols = [
            ("authoritative_deadline", "DATETIME"),
            ("session_key", "TEXT"),
            ("last_heartbeat", "TIMESTAMP"),
            ("max_warnings", "INTEGER DEFAULT 5"),
            ("time_adjust_delta", "INTEGER DEFAULT 0"),
            ("time_adjusted_at", "DATETIME"),
            ("tab_closed", "INTEGER DEFAULT 0"),
            ("pause_reason", "TEXT"),
            ("resume_requested_at", "DATETIME"),
            ("updated_at", "TIMESTAMP")
        ]
        for col_name, col_type in new_ce_cols:
            if col_name not in ce_cols:
                conn.execute(f"ALTER TABLE ce_attempts ADD COLUMN {col_name} {col_type};")
        conn.commit()

        cur.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='uq_ce_attempts_student_exam_in_progress';")
        if not cur.fetchone():
            cur.execute("""
                SELECT 1 FROM ce_attempts
                WHERE status = 'in_progress'
                GROUP BY student_id, exam_id
                HAVING COUNT(*) > 1
                LIMIT 1;
            """)
            if cur.fetchone() is None:
                conn.execute("""
                    CREATE UNIQUE INDEX IF NOT EXISTS uq_ce_attempts_student_exam_in_progress
                    ON ce_attempts(student_id, exam_id)
                    WHERE status = 'in_progress';
                """)
                conn.commit()

        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='ce_question_groups';")
        if cur.fetchone():
            cur.execute("PRAGMA table_info(ce_question_groups);")
            ce_grp_cols = {c[1] for c in cur.fetchall()}
            if "instruction_text" not in ce_grp_cols:
                conn.execute("ALTER TABLE ce_question_groups ADD COLUMN instruction_text TEXT;")
            conn.commit()

        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='ce_students';")
        if cur.fetchone():
            cur.execute("PRAGMA table_info(ce_students);")
            ce_stud_cols = {c[1] for c in cur.fetchall()}
            if "photo" not in ce_stud_cols:
                conn.execute("ALTER TABLE ce_students ADD COLUMN photo TEXT DEFAULT 'default.png';")
            conn.commit()

        # Non-destructive uniqueness check & revision columns for exam_question_responses
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='exam_question_responses';")
        if cur.fetchone():
            cur.execute("PRAGMA table_info(exam_question_responses);")
            eqr_cols = {c[1] for c in cur.fetchall()}
            if "client_revision" not in eqr_cols:
                conn.execute("ALTER TABLE exam_question_responses ADD COLUMN client_revision INTEGER DEFAULT 0;")
            if "client_timestamp" not in eqr_cols:
                conn.execute("ALTER TABLE exam_question_responses ADD COLUMN client_timestamp INTEGER DEFAULT 0;")
            conn.commit()

            cur.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='uq_eqr_attempt_question';")
            if not cur.fetchone():
                cur.execute("""
                    SELECT 1 FROM exam_question_responses 
                    GROUP BY attempt_id, question_id 
                    HAVING COUNT(*) > 1 
                    LIMIT 1;
                """)
                if cur.fetchone() is None:
                    conn.execute("""
                        CREATE UNIQUE INDEX IF NOT EXISTS uq_eqr_attempt_question 
                        ON exam_question_responses(attempt_id, question_id);
                    """)
                    conn.commit()
                else:
                    logger.warning(
                        "Duplicate records detected in exam_question_responses; skipping automatic unique index creation. "
                        "Run separate migration script: migrations/reconcile_duplicate_responses.py"
                    )

        # Unique index & revision columns on ce_attempt_questions
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='ce_attempt_questions';")
        if cur.fetchone():
            cur.execute("PRAGMA table_info(ce_attempt_questions);")
            ce_aq_cols = {c[1] for c in cur.fetchall()}
            if "client_revision" not in ce_aq_cols:
                conn.execute("ALTER TABLE ce_attempt_questions ADD COLUMN client_revision INTEGER DEFAULT 0;")
            if "client_timestamp" not in ce_aq_cols:
                conn.execute("ALTER TABLE ce_attempt_questions ADD COLUMN client_timestamp INTEGER DEFAULT 0;")
            if "time_spent" not in ce_aq_cols:
                conn.execute("ALTER TABLE ce_attempt_questions ADD COLUMN time_spent INTEGER DEFAULT 0;")
            if "started_at" not in ce_aq_cols:
                conn.execute("ALTER TABLE ce_attempt_questions ADD COLUMN started_at DATETIME;")
            if "completed_at" not in ce_aq_cols:
                conn.execute("ALTER TABLE ce_attempt_questions ADD COLUMN completed_at TIMESTAMP;")
            conn.commit()

            cur.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='uq_ce_aq_attempt_question';")
            if not cur.fetchone():
                cur.execute("""
                    SELECT 1 FROM ce_attempt_questions 
                    GROUP BY attempt_id, question_id 
                    HAVING COUNT(*) > 1 
                    LIMIT 1;
                """)
                if cur.fetchone() is None:
                    conn.execute("""
                        CREATE UNIQUE INDEX IF NOT EXISTS uq_ce_aq_attempt_question 
                        ON ce_attempt_questions(attempt_id, question_id);
                    """)
                    conn.commit()

        # Warning reset audit table
        conn.execute("""
            CREATE TABLE IF NOT EXISTS warning_reset_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                attempt_id INTEGER NOT NULL,
                exam_type TEXT NOT NULL,
                student_id INTEGER NOT NULL,
                exam_id INTEGER NOT NULL,
                reset_by TEXT NOT NULL,
                role TEXT NOT NULL,
                previous_count INTEGER NOT NULL,
                new_count INTEGER NOT NULL,
                reason TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        conn.commit()

        # Run Phase 4.6 non-destructive schema initialization
        init_phase4_6_schema(conn)

        # Run v2 licensing & desktop recovery non-destructive schema initialization
        init_license_tables(conn)

        # Ensure v2.13 Copilot chat history tables exist
        from cognitara.services.copilot_history import ensure_copilot_history_tables
        ensure_copilot_history_tables(conn)

        _CHECKED_DBS.add(db_file)
    except Exception as e:
        logger.error(f"Error checking deadline columns: {e}")

def ensure_force_submit_column(conn):
    """Add force_submit column to scores table if it doesn't exist"""
    try:
        conn.execute("ALTER TABLE scores ADD COLUMN force_submit INTEGER DEFAULT 0")
        conn.commit()
    except sqlite3.OperationalError:
        pass

def ensure_section_active_column(conn):
    """Add active column to section tables if they don't exist"""
    try:
        conn.execute("ALTER TABLE exam_sections ADD COLUMN active INTEGER DEFAULT 1")
        conn.commit()
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE ce_sections ADD COLUMN active INTEGER DEFAULT 1")
        conn.commit()
    except sqlite3.OperationalError:
        pass

def init_analytics_tables(conn):
    """Create analytics-related tables if they don't exist"""
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS exam_question_responses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                attempt_id INTEGER NOT NULL,
                question_id INTEGER NOT NULL,
                student_id INTEGER NOT NULL,
                exam_id INTEGER NOT NULL,
                section_id INTEGER,
                user_answer TEXT,
                is_correct INTEGER DEFAULT 0,
                time_spent INTEGER DEFAULT 0,
                answered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (attempt_id) REFERENCES scores(id),
                FOREIGN KEY (question_id) REFERENCES questions(id),
                FOREIGN KEY (student_id) REFERENCES students(id),
                FOREIGN KEY (exam_id) REFERENCES exams(id)
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_eqr_attempt ON exam_question_responses(attempt_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_eqr_exam ON exam_question_responses(exam_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_eqr_student ON exam_question_responses(student_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_eqr_section ON exam_question_responses(section_id)")
        conn.commit()
    except Exception as e:
        logger.error(f"Error creating analytics tables: {e}")

def init_exam_management_tables(conn):
    """Create tables needed for exam management features"""
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS exam_deactivation_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                exam_id INTEGER,
                admin_username TEXT,
                reason TEXT,
                deactivated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS exam_versions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                exam_id INTEGER,
                version_number INTEGER,
                exam_snapshot TEXT,
                changed_by TEXT,
                change_description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        try:
            conn.execute("ALTER TABLE exams ADD COLUMN deactivated INTEGER DEFAULT 0")
        except sqlite3.OperationalError:
            pass
        conn.commit()
    except Exception as e:
        logger.error(f"Error creating exam management tables: {e}")

def init_phase4_6_schema(conn):
    """
    Phase 4.6 non-destructive schema additions:
    Classes, School Settings, CE Settings, Grading Schemes, Progression, and Explanations.
    """
    try:
        cur = conn.cursor()
        # 1. Classes Table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS classes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                display_order INTEGER NOT NULL DEFAULT 0,
                level_category TEXT DEFAULT 'Secondary',
                active INTEGER NOT NULL DEFAULT 1,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_classes_order ON classes(display_order);")

        nerdc_defaults = [
            ("Primary 1", 10, "Primary"), ("Primary 2", 20, "Primary"), ("Primary 3", 30, "Primary"),
            ("Primary 4", 40, "Primary"), ("Primary 5", 50, "Primary"), ("Primary 6", 60, "Primary"),
            ("JSS 1", 70, "Junior Secondary"), ("JSS 2", 80, "Junior Secondary"), ("JSS 3", 90, "Junior Secondary"),
            ("SSS 1", 100, "Senior Secondary"), ("SSS 2", 110, "Senior Secondary"), ("SSS 3", 120, "Senior Secondary"),
            ("Grade 1", 11, "Primary"), ("Grade 2", 21, "Primary"), ("Grade 3", 31, "Primary"),
            ("Grade 4", 41, "Primary"), ("Grade 5", 51, "Primary"), ("Grade 6", 61, "Primary"),
            ("Grade 7", 71, "Junior Secondary"), ("Grade 8", 81, "Junior Secondary"), ("Grade 9", 91, "Junior Secondary"),
            ("Grade 10", 101, "Senior Secondary"), ("Grade 11", 111, "Senior Secondary"), ("Grade 12", 121, "Senior Secondary")
        ]
        for c_name, order_idx, category in nerdc_defaults:
            cur.execute("INSERT OR IGNORE INTO classes (name, display_order, level_category, active) VALUES (?, ?, ?, 1)", (c_name, order_idx, category))

        # 2. Grading Schemes & Rules
        cur.execute("""
            CREATE TABLE IF NOT EXISTS grading_schemes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT,
                scheme_type TEXT NOT NULL DEFAULT 'school',
                is_default INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS grading_scheme_rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scheme_id INTEGER NOT NULL,
                grade_label TEXT NOT NULL,
                min_percentage REAL NOT NULL,
                max_percentage REAL NOT NULL,
                grade_point REAL DEFAULT 0.0,
                remark TEXT NOT NULL,
                badge_color TEXT DEFAULT '#10b981',
                display_order INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (scheme_id) REFERENCES grading_schemes(id) ON DELETE CASCADE
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_gsr_scheme ON grading_scheme_rules(scheme_id);")

        cur.execute("SELECT id FROM grading_schemes WHERE name = 'WAEC 9-Point Scale'")
        row = cur.fetchone()
        if not row:
            cur.execute("""
                INSERT INTO grading_schemes (name, description, scheme_type, is_default)
                VALUES ('WAEC 9-Point Scale', 'Official West African Examinations Council 9-point secondary grading standard', 'school', 1)
            """)
            waec_id = cur.lastrowid
            waec_rules = [
                (waec_id, 'A1', 75.0, 100.0, 4.0, 'Excellent', '#059669', 1),
                (waec_id, 'B2', 70.0, 75.0, 3.5, 'Very Good', '#10b981', 2),
                (waec_id, 'B3', 65.0, 70.0, 3.0, 'Good', '#34d399', 3),
                (waec_id, 'C4', 60.0, 65.0, 2.5, 'Credit', '#3b82f6', 4),
                (waec_id, 'C5', 55.0, 60.0, 2.0, 'Credit', '#60a5fa', 5),
                (waec_id, 'C6', 50.0, 55.0, 1.5, 'Credit', '#818cf8', 6),
                (waec_id, 'D7', 45.0, 50.0, 1.0, 'Pass', '#f59e0b', 7),
                (waec_id, 'E8', 40.0, 45.0, 0.5, 'Pass', '#fb923c', 8),
                (waec_id, 'F9', 0.0, 40.0, 0.0, 'Fail', '#ef4444', 9),
            ]
            cur.executemany("""
                INSERT INTO grading_scheme_rules 
                (scheme_id, grade_label, min_percentage, max_percentage, grade_point, remark, badge_color, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, waec_rules)
        else:
            waec_id = row[0]

        cur.execute("SELECT id FROM grading_schemes WHERE name = 'Standard Letter (A-F)'")
        if not cur.fetchone():
            cur.execute("""
                INSERT INTO grading_schemes (name, description, scheme_type, is_default)
                VALUES ('Standard Letter (A-F)', 'Universal 5-point academic scale (A, B, C, D, F)', 'school', 0)
            """)
            letter_id = cur.lastrowid
            letter_rules = [
                (letter_id, 'A', 90.0, 100.0, 4.0, 'Excellent', '#10b981', 1),
                (letter_id, 'B', 80.0, 90.0, 3.0, 'Very Good', '#3b82f6', 2),
                (letter_id, 'C', 70.0, 80.0, 2.0, 'Good', '#8b5cf6', 3),
                (letter_id, 'D', 60.0, 70.0, 1.0, 'Pass', '#f59e0b', 4),
                (letter_id, 'F', 0.0, 60.0, 0.0, 'Fail', '#ef4444', 5),
            ]
            cur.executemany("""
                INSERT INTO grading_scheme_rules 
                (scheme_id, grade_label, min_percentage, max_percentage, grade_point, remark, badge_color, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, letter_rules)

        # 3. School Settings
        cur.execute("""
            CREATE TABLE IF NOT EXISTS school_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                school_name TEXT NOT NULL DEFAULT 'CogniTara High School',
                school_motto TEXT DEFAULT 'Knowledge, Integrity, Excellence',
                school_address TEXT DEFAULT '',
                school_phone TEXT DEFAULT '',
                school_email TEXT DEFAULT '',
                school_logo TEXT DEFAULT 'default_logo.png',
                academic_session TEXT NOT NULL DEFAULT '2026/2027',
                current_term TEXT NOT NULL DEFAULT 'First Term',
                default_result_visibility TEXT NOT NULL DEFAULT 'immediate',
                allow_teacher_release INTEGER NOT NULL DEFAULT 0,
                allow_student_review INTEGER NOT NULL DEFAULT 1,
                active_grading_scheme_id INTEGER DEFAULT NULL,
                anti_cheating_profile TEXT DEFAULT 'medium',
                max_warnings INTEGER NOT NULL DEFAULT 5,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (active_grading_scheme_id) REFERENCES grading_schemes(id) ON DELETE SET NULL
            );
        """)
        cur.execute("PRAGMA table_info(school_settings);")
        school_cols = {c[1] for c in cur.fetchall()}
        if "max_warnings" not in school_cols:
            conn.execute("ALTER TABLE school_settings ADD COLUMN max_warnings INTEGER DEFAULT 5;")

        cur.execute("""
            INSERT OR IGNORE INTO school_settings (id, school_name, academic_session, current_term, default_result_visibility, active_grading_scheme_id, anti_cheating_profile, max_warnings)
            VALUES (1, 'CogniTara High School', '2026/2027', 'First Term', 'immediate', ?, 'medium', 5)
        """, (waec_id,))

        # 4. CE Settings
        cur.execute("""
            CREATE TABLE IF NOT EXISTS ce_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                portal_title TEXT NOT NULL DEFAULT 'Entrance Examination Portal',
                institution_name TEXT NOT NULL DEFAULT 'CogniTara Academy',
                portal_logo TEXT DEFAULT 'default_ce_logo.png',
                admission_session TEXT NOT NULL DEFAULT '2026/2027',
                admission_batch TEXT NOT NULL DEFAULT 'Batch A',
                registration_open INTEGER NOT NULL DEFAULT 1,
                direct_submit INTEGER NOT NULL DEFAULT 0,
                result_visibility TEXT NOT NULL DEFAULT 'hidden',
                default_passing_score INTEGER NOT NULL DEFAULT 50,
                pending_message TEXT DEFAULT 'Your examination has been completed and is currently under administrative review.',
                approved_message TEXT DEFAULT 'Congratulations! Your application has been approved for admission.',
                rejected_message TEXT DEFAULT 'We regret to inform you that your application was unsuccessful for this session.',
                active_ce_grading_scheme_id INTEGER DEFAULT NULL,
                anti_cheating_profile TEXT DEFAULT 'medium',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (active_ce_grading_scheme_id) REFERENCES grading_schemes(id) ON DELETE SET NULL
            );
        """)
        cur.execute("PRAGMA table_info(ce_settings);")
        ce_set_cols = {c[1] for c in cur.fetchall()}
        if "direct_submit" not in ce_set_cols:
            conn.execute("ALTER TABLE ce_settings ADD COLUMN direct_submit INTEGER DEFAULT 0;")

        cur.execute("""
            INSERT OR IGNORE INTO ce_settings (id, portal_title, institution_name, admission_session, result_visibility, default_passing_score, anti_cheating_profile, direct_submit)
            VALUES (1, 'Entrance Examination Portal', 'CogniTara Academy', '2026/2027', 'hidden', 50, 'medium', 0)
        """)

        # 5. Columns additions (exams, ce_exams, scores, ce_attempts, questions)
        cur.execute("PRAGMA table_info(exams);")
        exam_cols = {c[1] for c in cur.fetchall()}
        for col_name, col_def in [
            ("result_release_policy", "TEXT DEFAULT 'inherit'"),
            ("results_released", "INTEGER DEFAULT 1"),
            ("results_release_at", "DATETIME DEFAULT NULL"),
            ("grading_scheme_id", "INTEGER DEFAULT NULL"),
            ("anti_cheating_profile", "TEXT DEFAULT 'inherit'")
        ]:
            if col_name not in exam_cols:
                conn.execute(f"ALTER TABLE exams ADD COLUMN {col_name} {col_def};")

        cur.execute("PRAGMA table_info(ce_exams);")
        ce_exam_cols = {c[1] for c in cur.fetchall()}
        for col_name, col_def in [
            ("results_released", "INTEGER DEFAULT 0"),
            ("release_date", "DATETIME DEFAULT NULL"),
            ("anti_cheating_profile", "TEXT DEFAULT 'inherit'")
        ]:
            if col_name not in ce_exam_cols:
                conn.execute(f"ALTER TABLE ce_exams ADD COLUMN {col_name} {col_def};")

        cur.execute("PRAGMA table_info(scores);")
        scores_cols = {c[1] for c in cur.fetchall()}
        for col_name, col_def in [
            ("grade_label", "TEXT DEFAULT NULL"),
            ("grade_remark", "TEXT DEFAULT NULL"),
            ("results_released", "INTEGER DEFAULT 1"),
            ("auto_submitted_reason", "TEXT DEFAULT NULL")
        ]:
            if col_name not in scores_cols:
                conn.execute(f"ALTER TABLE scores ADD COLUMN {col_name} {col_def};")

        cur.execute("PRAGMA table_info(ce_attempts);")
        ce_att_cols = {c[1] for c in cur.fetchall()}
        for col_name, col_def in [
            ("grade_label", "TEXT DEFAULT NULL"),
            ("grade_remark", "TEXT DEFAULT NULL"),
            ("results_released", "INTEGER DEFAULT 0"),
            ("auto_submitted_reason", "TEXT DEFAULT NULL")
        ]:
            if col_name not in ce_att_cols:
                conn.execute(f"ALTER TABLE ce_attempts ADD COLUMN {col_name} {col_def};")

        # Migrate school_settings and ce_settings additions
        cur.execute("PRAGMA table_info(school_settings);")
        school_cols = {c[1] for c in cur.fetchall()}
        if "max_warnings" not in school_cols:
            conn.execute("ALTER TABLE school_settings ADD COLUMN max_warnings INTEGER DEFAULT 5;")
        if "ai_provider" not in school_cols:
            conn.execute("ALTER TABLE school_settings ADD COLUMN ai_provider TEXT DEFAULT '';")
        if "ai_api_key_enc" not in school_cols:
            conn.execute("ALTER TABLE school_settings ADD COLUMN ai_api_key_enc TEXT DEFAULT '';")
        if "ai_model_override" not in school_cols:
            conn.execute("ALTER TABLE school_settings ADD COLUMN ai_model_override TEXT DEFAULT '';")

        cur.execute("PRAGMA table_info(ce_settings);")
        ce_set_cols = {c[1] for c in cur.fetchall()}
        if "direct_submit" not in ce_set_cols:
            conn.execute("ALTER TABLE ce_settings ADD COLUMN direct_submit INTEGER DEFAULT 0;")

        cur.execute("PRAGMA table_info(questions);")
        q_cols = {c[1] for c in cur.fetchall()}
        if "explanation" not in q_cols:
            conn.execute("ALTER TABLE questions ADD COLUMN explanation TEXT DEFAULT NULL;")

        # 6. Progression tables
        cur.execute("""
            CREATE TABLE IF NOT EXISTS academic_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                start_date DATE,
                end_date DATE,
                is_current INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("INSERT OR IGNORE INTO academic_sessions (name, is_current) VALUES ('2026/2027', 1);")

        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_enrollment_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER NOT NULL,
                session_name TEXT NOT NULL,
                class_name TEXT NOT NULL,
                term TEXT NOT NULL DEFAULT 'Full Session',
                status TEXT NOT NULL DEFAULT 'enrolled',
                specialisation TEXT,
                recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_id) REFERENCES students(id)
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_seh_student ON student_enrollment_history(student_id);")

        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_promotions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_id INTEGER NOT NULL,
                from_class TEXT NOT NULL,
                to_class TEXT NOT NULL,
                from_session TEXT,
                to_session TEXT,
                promoted_by TEXT,
                role TEXT,
                promotion_type TEXT DEFAULT 'promoted',
                specialisation TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sp_student ON student_promotions(student_id);")

        conn.commit()
    except Exception as e:
        logger.error(f"Error in init_phase4_6_schema: {e}")


def init_license_tables(conn):
    """
    Non-destructive v2 desktop licensing & recovery schema additions:
    - local_license_state: Anchor C of the triple-anchor anti-clock-tamper vault
    - admin_recovery_codes: Hashed one-time super admin recovery codes
    """
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS local_license_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                license_id TEXT NOT NULL,
                max_seen_utc INTEGER NOT NULL,
                used_seconds INTEGER NOT NULL DEFAULT 0,
                lock_state TEXT NOT NULL DEFAULT 'ACTIVE',
                active_exam_drain_until INTEGER DEFAULT NULL,
                vault_checksum TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS admin_recovery_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_id INTEGER NOT NULL,
                code_hash TEXT NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                used_at DATETIME DEFAULT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (admin_id) REFERENCES admin(id) ON DELETE CASCADE
            );
        """)
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_admin_recovery_admin ON admin_recovery_codes(admin_id, used);"
        )
        conn.commit()
        ensure_admin_identity_schema(conn)
    except Exception as e:
        logger.error(f"Error in init_license_tables: {e}")


def ensure_admin_identity_schema(conn):
    """
    Idempotently adds individual admin identity columns (full_name, is_superadmin,
    photo, updated_at) to SQLite `admin` and marks the single desktop-registered
    primary Super Admin row (`is_superadmin = 1`) if none is marked yet.
    """
    try:
        cur = conn.cursor()
        exists = cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='admin'"
        ).fetchone()
        if not exists:
            return

        admin_cols = {c[1] for c in cur.execute("PRAGMA table_info(admin)").fetchall()}
        if "full_name" not in admin_cols:
            cur.execute("ALTER TABLE admin ADD COLUMN full_name TEXT NOT NULL DEFAULT '';")
        if "is_superadmin" not in admin_cols:
            cur.execute("ALTER TABLE admin ADD COLUMN is_superadmin INTEGER NOT NULL DEFAULT 0;")
        if "photo" not in admin_cols:
            cur.execute("ALTER TABLE admin ADD COLUMN photo TEXT DEFAULT '';")
        if "updated_at" not in admin_cols:
            cur.execute("ALTER TABLE admin ADD COLUMN updated_at DATETIME DEFAULT NULL;")
            cur.execute("UPDATE admin SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL;")

        super_cnt = int(cur.execute("SELECT COUNT(*) FROM admin WHERE is_superadmin = 1").fetchone()[0] or 0)
        total_cnt = int(cur.execute("SELECT COUNT(*) FROM admin").fetchone()[0] or 0)
        if super_cnt == 0 and total_cnt > 0:
            picked_id = None
            has_rec = cur.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='admin_recovery_codes'"
            ).fetchone()
            if has_rec:
                rec_row = cur.execute(
                    """
                    SELECT rc.admin_id
                    FROM admin_recovery_codes rc
                    JOIN admin a ON a.id = rc.admin_id
                    ORDER BY rc.id ASC
                    LIMIT 1
                    """
                ).fetchone()
                if rec_row:
                    picked_id = int(rec_row[0])

            if picked_id is None:
                sa_row = cur.execute(
                    "SELECT id FROM admin WHERE LOWER(username) = 'superadmin' ORDER BY id ASC LIMIT 1"
                ).fetchone()
                if sa_row:
                    picked_id = int(sa_row[0])

            if picked_id is None:
                first_row = cur.execute("SELECT id FROM admin ORDER BY id ASC LIMIT 1").fetchone()
                if first_row:
                    picked_id = int(first_row[0])

            if picked_id is not None:
                cur.execute(
                    "UPDATE admin SET is_superadmin = 1, updated_at = COALESCE(updated_at, CURRENT_TIMESTAMP) WHERE id = ?",
                    (picked_id,),
                )
        conn.commit()
    except Exception as e:
        logger.error(f"Error in ensure_admin_identity_schema: {e}")


def _slug_subject_uid(name: str) -> str:
    import re
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(name or "").strip().lower()).strip("-")
    return f"subj:{cleaned or 'general'}"


def _default_subject_code(name: str) -> str:
    import re
    words = [w for w in re.split(r"[^A-Za-z0-9]+", str(name or "").strip()) if w]
    if not words:
        return "GEN"
    if len(words) == 1:
        return words[0][:3].upper()
    return "".join(w[0] for w in words[:4]).upper()


def _infer_subject_department(name: str) -> str:
    low = str(name or "").strip().lower()
    if any(k in low for k in ("math", "physic", "chem", "bio", "science", "computer", "ict", "tech", "data", "agri")):
        return "STEM"
    if any(k in low for k in ("english", "french", "yoruba", "igbo", "hausa", "arabic", "literature", "language")):
        return "Languages"
    if any(k in low for k in ("econ", "account", "commerce", "business", "marketing", "book keeping")):
        return "Commercial"
    if any(k in low for k in ("gov", "hist", "civic", "social", "geo", "crs", "irs", "christian", "islamic", "relig")):
        return "Humanities"
    if any(k in low for k in ("art", "music", "home econ", "catering", "garment", "wood", "metal", "craft", "dye")):
        return "Vocational"
    return "General"


def backfill_school_subjects(conn):
    """
    Idempotently imports distinct non-empty exams.subject_tag values into subjects,
    seeds 'General' if subjects is empty, and backfills exams.subject_id.
    """
    cur = conn.cursor()
    existing_rows = cur.execute(
        "SELECT id, name, sync_uid FROM subjects WHERE deleted_at IS NULL"
    ).fetchall()
    by_lower = {}
    used_uids = set()
    for row in existing_rows:
        rid = int(row[0])
        rname = str(row[1] or "").strip()
        ruid = str(row[2] or "").strip()
        if rname:
            by_lower[rname.lower()] = (rid, rname)
        if ruid:
            used_uids.add(ruid)

    # Collect existing exam subject tags
    exam_tags = []
    try:
        rows = cur.execute(
            "SELECT DISTINCT TRIM(subject_tag) FROM exams WHERE subject_tag IS NOT NULL AND TRIM(subject_tag) != ''"
        ).fetchall()
        exam_tags = [str(r[0]).strip() for r in rows if r and str(r[0] or "").strip()]
    except Exception:
        exam_tags = []

    if not by_lower and not exam_tags:
        exam_tags = ["General"]
    elif "general" not in by_lower:
        # Always ensure General exists as a safe fallback for unmapped imports
        exam_tags = ["General"] + [t for t in exam_tags if t.lower() != "general"]

    next_order = len(by_lower) + 1
    for raw_tag in exam_tags:
        clean_name = " ".join(raw_tag.split())
        low = clean_name.lower()
        if low in by_lower:
            continue
        base_uid = _slug_subject_uid(clean_name)
        uid = base_uid
        suffix = 2
        while uid in used_uids or cur.execute("SELECT 1 FROM subjects WHERE sync_uid = ?", (uid,)).fetchone():
            uid = f"{base_uid}-{suffix}"
            suffix += 1
        code = _default_subject_code(clean_name)
        dept = _infer_subject_department(clean_name)
        cur.execute(
            """
            INSERT INTO subjects (sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, 1, ?, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            (uid, clean_name, code, dept, next_order),
        )
        new_id = int(cur.lastrowid)
        by_lower[low] = (new_id, clean_name)
        used_uids.add(uid)
        next_order += 1

    # Backfill exams.subject_id where missing
    try:
        unlinked = cur.execute(
            "SELECT id, subject_tag FROM exams WHERE subject_id IS NULL"
        ).fetchall()
        for ex_id, ex_tag in unlinked:
            key = " ".join(str(ex_tag or "General").split()).lower() or "general"
            match = by_lower.get(key) or by_lower.get("general")
            if match:
                cur.execute(
                    "UPDATE exams SET subject_id = ? WHERE id = ?",
                    (match[0], int(ex_id)),
                )
    except Exception as exc:
        logger.debug("Subject backfill exam linking note: %s", exc)


def init_v221_governance_telemetry_schema(conn):
    """
    Idempotent v2.21.0 schema migrations:
    - ce_teacher_permissions (tiered Common Entrance delegation with sync_uid + deleted_at)
    - exam_collaborators (co-teacher & editor delegation with sync_uid + deleted_at)
    - subjects (Admin course/subject catalog with sync_uid + deleted_at)
    - usage_feature_daily (privacy-safe daily feature rollups with source_instance_id)
    - Columns on school_settings, pending_registrations, students, questions, ce_questions, exams, ce_exams
    """
    try:
        cur = conn.cursor()

        cur.execute("""
            CREATE TABLE IF NOT EXISTS ce_teacher_permissions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sync_uid TEXT NOT NULL UNIQUE,
                teacher_id INTEGER NOT NULL,
                permission_level TEXT NOT NULL CHECK (permission_level IN ('questions_only', 'exam_manager', 'full_access')),
                ce_exam_id INTEGER DEFAULT NULL,
                granted_by TEXT DEFAULT 'Admin',
                deleted_at DATETIME DEFAULT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
            );
        """)
        cur.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_ce_teacher_perm_unique
            ON ce_teacher_permissions (teacher_id, COALESCE(ce_exam_id, 0));
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_ce_teacher_perm_active
            ON ce_teacher_permissions (teacher_id, deleted_at);
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS exam_collaborators (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sync_uid TEXT NOT NULL UNIQUE,
                exam_id INTEGER NOT NULL,
                teacher_id INTEGER NOT NULL,
                access_role TEXT NOT NULL DEFAULT 'co_teacher' CHECK (access_role IN ('co_teacher', 'editor')),
                granted_by TEXT DEFAULT 'Admin',
                deleted_at DATETIME DEFAULT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
                FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE,
                UNIQUE (exam_id, teacher_id)
            );
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_exam_collab_teacher
            ON exam_collaborators (teacher_id, deleted_at);
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_exam_collab_exam
            ON exam_collaborators (exam_id, deleted_at);
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS subjects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sync_uid TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                code TEXT DEFAULT '',
                department TEXT DEFAULT 'General',
                active INTEGER NOT NULL DEFAULT 1,
                display_order INTEGER NOT NULL DEFAULT 0,
                deleted_at DATETIME DEFAULT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_subjects_active_name
            ON subjects (deleted_at, active, name);
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS usage_feature_daily (
                day_bucket TEXT NOT NULL,
                feature_key TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'system',
                surface TEXT NOT NULL DEFAULT 'offline',
                source_instance_id TEXT NOT NULL DEFAULT 'local',
                device_class TEXT NOT NULL DEFAULT 'desktop',
                hit_count INTEGER NOT NULL DEFAULT 0,
                error_count INTEGER NOT NULL DEFAULT 0,
                total_duration_ms INTEGER NOT NULL DEFAULT 0,
                unique_actors_json TEXT NOT NULL DEFAULT '[]',
                hourly_hits_json TEXT NOT NULL DEFAULT '{}',
                last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (day_bucket, feature_key, role, surface, source_instance_id, device_class)
            );
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_usage_feature_day
            ON usage_feature_daily (day_bucket DESC, feature_key);
        """)

        def _ensure_cols(table_name: str, specs):
            try:
                existing = {c[1] for c in cur.execute(f"PRAGMA table_info({table_name})").fetchall()}
            except Exception:
                return
            if not existing:
                return
            for col_name, col_def in specs:
                if col_name not in existing:
                    cur.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def};")

        _ensure_cols("school_settings", [
            ("teacher_student_registration_mode", "TEXT NOT NULL DEFAULT 'disabled'"),
            ("updated_at", "DATETIME DEFAULT NULL"),
        ])
        _ensure_cols("pending_registrations", [
            ("registered_by_role", "TEXT DEFAULT 'self'"),
            ("registered_by_teacher_id", "INTEGER DEFAULT NULL"),
            ("registered_by_name", "TEXT DEFAULT ''"),
            ("updated_at", "DATETIME DEFAULT NULL"),
        ])
        _ensure_cols("students", [
            ("registered_by_role", "TEXT DEFAULT 'admin'"),
            ("registered_by_teacher_id", "INTEGER DEFAULT NULL"),
            ("registered_by_name", "TEXT DEFAULT ''"),
            ("updated_at", "DATETIME DEFAULT NULL"),
        ])
        _ensure_cols("questions", [
            ("difficulty", "TEXT NOT NULL DEFAULT 'medium'"),
            ("bank_question_id", "TEXT NOT NULL DEFAULT ''"),
            ("bank_section", "TEXT NOT NULL DEFAULT ''"),
            ("bank_year", "INTEGER DEFAULT NULL"),
            ("bank_image_path", "TEXT NOT NULL DEFAULT ''"),
        ])
        _ensure_cols("ce_questions", [
            ("difficulty", "TEXT NOT NULL DEFAULT 'medium'"),
        ])
        _ensure_cols("exams", [
            ("difficulty_balance_mode", "TEXT NOT NULL DEFAULT 'balanced_auto'"),
            ("difficulty_mix_easy", "INTEGER NOT NULL DEFAULT 30"),
            ("difficulty_mix_medium", "INTEGER NOT NULL DEFAULT 50"),
            ("difficulty_mix_hard", "INTEGER NOT NULL DEFAULT 20"),
            ("subject_id", "INTEGER DEFAULT NULL"),
            ("exam_body", "TEXT NOT NULL DEFAULT ''"),
            ("std_config_json", "TEXT NOT NULL DEFAULT '{}'"),
        ])
        _ensure_cols("scores", [
            ("std_paper_json", "TEXT DEFAULT NULL"),
            ("std_result_json", "TEXT DEFAULT NULL"),
        ])
        _ensure_cols("ce_exams", [
            ("difficulty_balance_mode", "TEXT NOT NULL DEFAULT 'balanced_auto'"),
            ("difficulty_mix_easy", "INTEGER NOT NULL DEFAULT 30"),
            ("difficulty_mix_medium", "INTEGER NOT NULL DEFAULT 50"),
            ("difficulty_mix_hard", "INTEGER NOT NULL DEFAULT 20"),
        ])

        backfill_school_subjects(conn)
        conn.commit()
    except Exception as e:
        logger.error(f"Error in init_v221_governance_telemetry_schema: {e}")



