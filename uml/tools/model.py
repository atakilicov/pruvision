"""PRUVISION RAD UML model: single source of truth.

Every diagram (PlantUML) and the XMI model export are generated from the
data in this file by generate.py. Edit the model here, then regenerate.
"""

# --------------------------------------------------------------------------
# 3.4.1 Use case model
# --------------------------------------------------------------------------

ACTORS = {
    "Student": "Student",
    "Instructor": "Instructor",
    "InstitutionAdmin": "Institution Admin",
    "ExternalIS": "External Information System",
    "SystemAdmin": "System Admin",
    "Superadmin": "Superadmin",
}

USE_CASES = {
    "UC01": "Authenticate User",
    "UC02": "View Course Schedule",
    "UC03": "Participate in Automatic Attendance",
    "UC04": "Submit Additional Attendance Evidence",
    "UC05": "View Personal Attendance Records",
    "UC06": "Operate Mobile Master",
    "UC07": "Manage Assigned Attendance Sessions",
    "UC08": "Configure Course Attendance Policy",
    "UC09": "Review and Override Attendance Results",
    "UC10": "View and Export Course Attendance Reports",
    "UC11": "Manage Institutional Users and Roles",
    "UC12": "Manage Courses, Rooms and Timetables",
    "UC13": "Import and Synchronize Institutional Data",
    "UC14": "Register and Assign Physical Master",
    "UC15": "Configure and Monitor Physical Master",
    "UC16": "Configure Default Attendance Policies",
    "UC17": "Manage Institutional Reports and Data Retention",
    "UC18": "Maintain Devices and Platform Operations",
    "UC19": "Manage Platform-Wide Administration",
}

# (actor, use case)
UC_LINKS = [
    ("Student", "UC01"), ("Student", "UC02"), ("Student", "UC03"),
    ("Student", "UC04"), ("Student", "UC05"),
    ("Instructor", "UC01"), ("Instructor", "UC02"), ("Instructor", "UC06"),
    ("Instructor", "UC07"), ("Instructor", "UC08"), ("Instructor", "UC09"),
    ("Instructor", "UC10"),
    ("InstitutionAdmin", "UC01"), ("InstitutionAdmin", "UC11"),
    ("InstitutionAdmin", "UC12"), ("InstitutionAdmin", "UC13"),
    ("InstitutionAdmin", "UC14"), ("InstitutionAdmin", "UC15"),
    ("InstitutionAdmin", "UC16"), ("InstitutionAdmin", "UC17"),
    ("ExternalIS", "UC13"),
    ("SystemAdmin", "UC01"), ("SystemAdmin", "UC18"),
    ("Superadmin", "UC01"), ("Superadmin", "UC19"),
]

USE_CASE_DIAGRAMS = [
    {
        "file": "01_UseCase_Student_Instructor",
        "title": "Use Case Diagram: Student and Instructor",
        "actors": ["Student", "Instructor"],
        "use_cases": [f"UC{n:02d}" for n in range(1, 11)],
    },
    {
        "file": "02_UseCase_Institution_Admin",
        "title": "Use Case Diagram: Institution Admin",
        "actors": ["InstitutionAdmin", "ExternalIS"],
        "use_cases": ["UC01"] + [f"UC{n:02d}" for n in range(11, 18)],
    },
    {
        "file": "03_UseCase_Platform_Admin",
        "title": "Use Case Diagram: Platform Administration",
        "actors": ["SystemAdmin", "Superadmin"],
        "use_cases": ["UC01", "UC18", "UC19"],
    },
]

# --------------------------------------------------------------------------
# 3.4.2 Object model (analysis classes)
# --------------------------------------------------------------------------

# Enumerations used as attribute types. Literals are given only where the
# model itself defines them (state machines, operations); the rest are left
# for the RAD data dictionary.
ENUMERATIONS = {
    "InstitutionStatus": [],
    "InstitutionRole": ["STUDENT", "INSTRUCTOR", "INSTITUTION_ADMIN"],
    "MembershipStatus": ["ACTIVE", "INACTIVE"],
    "EnrollmentStatus": ["ENROLLED", "WITHDRAWN"],
    "ImportSource": [],
    "ImportStatus": [],
    "SessionState": ["SCHEDULED", "ACTIVE", "PAUSED", "ENDED"],
    "AttendanceStatus": ["PENDING", "VERIFIED", "REVIEW_REQUIRED",
                         "MANUALLY_APPROVED", "REJECTED"],
    "EvidenceSource": ["PHYSICAL_MASTER", "MOBILE_MASTER", "QR_CODE", "NFC_TAG"],
    "ReviewDecision": ["APPROVED", "REJECTED"],
    "MasterState": [],
    "MobileOS": ["IOS", "ANDROID"],
}
DATA_TYPES = ["UUID", "DateTime"]
PRIMITIVES = ["String", "Integer"]

# name -> {abstract, attrs: [(name, type)], ops: [(name, [(param, type)])]}
CLASSES = {
    "Institution": {
        "attrs": [("institutionId", "UUID"), ("name", "String"),
                  ("status", "InstitutionStatus")],
        "ops": [("manageDefaults", []), ("manageAcademicData", [])],
    },
    "UserAccount": {
        "attrs": [("userId", "UUID"), ("fullName", "String"),
                  ("email", "String")],
        "ops": [("viewSchedule", []), ("viewAttendance", [])],
    },
    "InstitutionalMembership": {
        "attrs": [("membershipId", "UUID"), ("role", "InstitutionRole"),
                  ("status", "MembershipStatus")],
        "ops": [("activate", []), ("deactivate", [])],
    },
    "Course": {
        "attrs": [("courseId", "UUID"), ("code", "String"),
                  ("title", "String")],
        "ops": [("scheduleSession", []), ("assignInstructor", [])],
    },
    "Room": {
        "attrs": [("roomId", "UUID"), ("name", "String"),
                  ("capacity", "Integer")],
        "ops": [("assignDevice", [])],
    },
    "Enrollment": {
        "attrs": [("enrollmentId", "UUID"), ("status", "EnrollmentStatus")],
        "ops": [("enroll", []), ("withdraw", [])],
    },
    "DataImportJob": {
        "attrs": [("importId", "UUID"), ("sourceType", "ImportSource"),
                  ("status", "ImportStatus")],
        "ops": [("previewMapping", []), ("validateRows", []),
                ("commitValidRows", [])],
    },
    "AttendanceSession": {
        "attrs": [("sessionId", "UUID"), ("startsAt", "DateTime"),
                  ("endsAt", "DateTime"), ("state", "SessionState")],
        "ops": [("start", []), ("pause", []), ("end", [])],
    },
    "AttendancePolicy": {
        "attrs": [("policyId", "UUID"), ("windowCount", "Integer"),
                  ("requiredCount", "Integer"),
                  ("toleranceMinutes", "Integer")],
        "ops": [("validateRules", []), ("evaluateEvidence", [])],
    },
    "VerificationWindow": {
        "attrs": [("windowId", "UUID"), ("startsAt", "DateTime"),
                  ("endsAt", "DateTime"), ("beaconMinor", "Integer")],
        "ops": [("isActiveAt", [("time", "DateTime")])],
    },
    "AttendanceRecord": {
        "attrs": [("recordId", "UUID"), ("status", "AttendanceStatus"),
                  ("updatedAt", "DateTime")],
        "ops": [("recalculate", []), ("markForReview", [])],
    },
    "AttendanceEvidence": {
        "attrs": [("eventId", "UUID"), ("observedAt", "DateTime"),
                  ("receivedAt", "DateTime"), ("source", "EvidenceSource")],
        "ops": [("validateForWindow", [])],
    },
    "AttendanceReview": {
        "attrs": [("reviewId", "UUID"), ("decision", "ReviewDecision"),
                  ("decidedAt", "DateTime"), ("reason", "String")],
        "ops": [("approve", []), ("reject", [])],
    },
    "AttendanceMaster": {
        "abstract": True,
        "attrs": [("masterId", "UUID"), ("state", "MasterState")],
        "ops": [("startBroadcast", []), ("pauseBroadcast", []),
                ("stopBroadcast", [])],
    },
    "PhysicalMaster": {
        "parent": "AttendanceMaster",
        "attrs": [("serialNumber", "String"), ("firmwareVersion", "String"),
                  ("connectionState", "String")],
        "ops": [("synchronizeSchedule", []), ("reportStatus", [])],
    },
    "MobileMaster": {
        "parent": "AttendanceMaster",
        "attrs": [("operatorUserId", "UUID"), ("mobilePlatform", "MobileOS")],
        "ops": [("prepareSession", []), ("startForegroundBroadcast", [])],
    },
}

# (id, end A, mult A, end B, mult B, label)
ASSOCIATIONS = [
    ("A01", "Institution", "1", "InstitutionalMembership", "0..*", "contains"),
    ("A02", "UserAccount", "1", "InstitutionalMembership", "0..*", "holds"),
    ("A03", "Institution", "1", "Course", "0..*", "offers"),
    ("A04", "Institution", "1", "Room", "0..*", "contains"),
    ("A05", "Course", "1", "Enrollment", "0..*", "has"),
    ("A06", "UserAccount", "1", "Enrollment", "0..*", "enrolled student"),
    ("A07", "UserAccount", "0..*", "Course", "0..*", "teaches"),
    ("A08", "Institution", "1", "DataImportJob", "0..*", "imports"),
    ("A09", "UserAccount", "1", "DataImportJob", "0..*", "initiates"),
    ("A10", "Course", "1", "AttendanceSession", "0..*", "scheduled sessions"),
    ("A11", "AttendanceSession", "1", "AttendancePolicy", "1", "policy snapshot"),
    ("A12", "AttendanceSession", "1", "VerificationWindow", "1..*", "windows"),
    ("A13", "AttendanceSession", "1", "AttendanceRecord", "0..*", "records"),
    ("A14", "UserAccount", "1", "AttendanceRecord", "0..*", "student"),
    ("A15", "AttendanceRecord", "1", "AttendanceEvidence", "0..*", "evidence"),
    ("A16", "AttendanceRecord", "1", "AttendanceReview", "0..*", "reviews"),
    ("A17", "UserAccount", "1", "AttendanceReview", "0..*", "reviewer"),
    ("A18", "VerificationWindow", "1", "AttendanceEvidence", "0..*", "observed in"),
    ("A19", "AttendanceMaster", "1", "AttendanceSession", "0..*", "broadcasts for"),
]

CLASS_DIAGRAMS = [
    {
        "file": "Fig06_Class_Institutional_Academic",
        "title": "Figure 6. Analysis Class Diagram: Institutional and Academic Domain",
        "classes": ["Institution", "UserAccount", "InstitutionalMembership",
                    "Course", "Room", "Enrollment", "DataImportJob"],
        "associations": ["A01", "A02", "A03", "A04", "A05", "A06", "A07",
                         "A08", "A09"],
        "notes": [("UserAccount",
                   "Student, Instructor, Institution Admin,\n"
                   "System Admin and Superadmin are roles\n"
                   "and permissions, not subclasses of user.")],
    },
    {
        "file": "Fig07_Class_Attendance_Master",
        "title": "Figure 7. Analysis Class Diagram: Attendance and Master Domain",
        "classes": ["Course", "UserAccount", "AttendanceSession",
                    "AttendancePolicy", "VerificationWindow",
                    "AttendanceRecord", "AttendanceEvidence",
                    "AttendanceReview", "AttendanceMaster", "PhysicalMaster",
                    "MobileMaster"],
        # Shared classes are shown with a reduced member list on this view.
        "member_subset": {
            "Course": (["courseId", "code"], ["scheduleSession"]),
            "UserAccount": (["userId", "fullName"], ["viewAttendance"]),
        },
        "associations": ["A10", "A11", "A12", "A13", "A14", "A15", "A16",
                         "A17", "A18", "A19"],
        "notes": [],
    },
]

# --------------------------------------------------------------------------
# 3.4.3 Dynamic model: sequence diagrams
# --------------------------------------------------------------------------
# Steps:
#   ("msg", src, dst, text, sort)  sort: sync | async | reply
#   ("loop"|"alt"|"opt", guard) ... ("else", guard) ... ("end",)
#   ("note", [participants], text)
#   ("divider", text)

SEQUENCES = [
    {
        "file": "Fig08_Seq_Automatic_Attendance",
        "title": "Figure 8. Sequence Diagram: Automatic Attendance Verification",
        "scenario": "SCN-01",
        "participants": [
            ("PM", "participant", "Physical Master"),
            ("SA", "participant", "Student Mobile App"),
            ("API", "participant", "PRUVISION API"),
            ("DS", "database", "Data Store"),
        ],
        "steps": [
            ("note", ["PM", "DS"], "Attendance session is active. Schedule, verification windows and\n"
                                  "attendance policy are synchronized to the Physical Master."),
            ("loop", "for each verification window of the session"),
            ("msg", "PM", "PM", "deriveIdentifier(sessionId, windowId)", "sync"),
            ("msg", "PM", "SA", "broadcast BLE attendance identifier", "async"),
            ("msg", "SA", "SA", "detect identifier, record observedAt", "sync"),
            ("msg", "SA", "API", "submitEvidence(sessionId, windowId, identifier, observedAt)", "sync"),
            ("msg", "API", "DS", "load session, enrollment, window and policy", "sync"),
            ("msg", "DS", "API", "session context", "reply"),
            ("msg", "API", "API", "validateObservation()", "sync"),
            ("alt", "observation valid"),
            ("msg", "API", "DS", "store AttendanceEvidence", "sync"),
            ("msg", "API", "SA", "accepted", "reply"),
            ("else", "invalid identifier, window or enrollment"),
            ("msg", "API", "SA", "rejected(reason)", "reply"),
            ("end",),
            ("end",),
            ("msg", "API", "API", "evaluateRecord(policy snapshot)", "sync"),
            ("alt", "validEvidence >= requiredCount"),
            ("msg", "API", "DS", "set AttendanceRecord status = VERIFIED", "sync"),
            ("else", "validEvidence < requiredCount"),
            ("msg", "API", "DS", "set AttendanceRecord status = REVIEW_REQUIRED", "sync"),
            ("end",),
            ("msg", "API", "SA", "publish attendance result", "async"),
            ("note", ["API", "DS"], "Insufficient evidence never results\nin automatic absence."),
        ],
    },
    {
        "file": "Fig09_Seq_Offline_Evidence_Sync",
        "title": "Figure 9. Sequence Diagram: Offline Attendance Evidence Synchronization",
        "scenario": "SCN-03",
        "participants": [
            ("PM", "participant", "Physical Master"),
            ("SA", "participant", "Student Mobile App"),
            ("LQ", "collections", "Local Evidence Queue"),
            ("API", "participant", "PRUVISION API"),
            ("DS", "database", "Data Store"),
        ],
        "steps": [
            ("note", ["PM", "LQ"], "Internet connection is unavailable. The Physical Master holds a valid\n"
                                  "synchronized schedule and reliable time information."),
            ("loop", "for each verification window during the outage"),
            ("msg", "PM", "SA", "broadcast BLE attendance identifier", "async"),
            ("msg", "SA", "SA", "detect identifier, record observedAt", "sync"),
            ("msg", "SA", "SA", "checkConnectivity(): unavailable", "sync"),
            ("msg", "SA", "LQ", "enqueue(eventId, windowId, identifier, observedAt)", "sync"),
            ("end",),
            ("divider", "Connectivity restored"),
            ("msg", "SA", "LQ", "getPendingObservations()", "sync"),
            ("msg", "LQ", "SA", "pending observations", "reply"),
            ("loop", "for each pending observation"),
            ("msg", "SA", "API", "submitEvidence(eventId, sessionId, windowId, identifier, observedAt)", "sync"),
            ("msg", "API", "DS", "findEvidence(eventId)", "sync"),
            ("msg", "DS", "API", "lookup result", "reply"),
            ("alt", "duplicate eventId"),
            ("msg", "API", "SA", "acknowledged (duplicate ignored)", "reply"),
            ("else", "identifier and timing valid for the window"),
            ("msg", "API", "DS", "store AttendanceEvidence", "sync"),
            ("msg", "API", "SA", "accepted", "reply"),
            ("else", "timing or validity cannot be established"),
            ("msg", "API", "DS", "store observation excluded from automatic verification", "sync"),
            ("msg", "API", "SA", "acknowledged (excluded)", "reply"),
            ("end",),
            ("msg", "SA", "LQ", "remove(eventId)", "sync"),
            ("end",),
            ("msg", "API", "API", "re-evaluate affected AttendanceRecords", "sync"),
            ("note", ["API", "DS"], "Records without sufficient valid evidence\nmove to REVIEW_REQUIRED."),
        ],
    },
    {
        "file": "Fig10_Seq_Mobile_Master",
        "title": "Figure 10. Sequence Diagram: Mobile Master Operation",
        "scenario": "SCN-04",
        "participants": [
            ("INS", "actor", "Instructor"),
            ("MA", "participant", "Instructor Mobile App"),
            ("BLE", "participant", "Native Bluetooth Module"),
            ("SA", "participant", "Student Mobile App"),
            ("API", "participant", "PRUVISION API"),
        ],
        "steps": [
            ("msg", "INS", "MA", "open scheduled course session", "sync"),
            ("msg", "MA", "API", "getSessionPlan(courseId)", "sync"),
            ("msg", "API", "MA", "session, verification windows, identifiers", "reply"),
            ("msg", "INS", "MA", "startSession()", "sync"),
            ("msg", "MA", "API", "startSession(sessionId, masterType = MOBILE)", "sync"),
            ("msg", "API", "MA", "session state = ACTIVE", "reply"),
            ("msg", "MA", "BLE", "startAdvertising()", "sync"),
            ("note", ["MA", "BLE"], "On iOS the application may need to remain\nin the foreground while broadcasting."),
            ("loop", "for each verification window while the session is active"),
            ("msg", "MA", "BLE", "setAdvertisingIdentifier(windowIdentifier)", "sync"),
            ("msg", "BLE", "SA", "broadcast BLE attendance identifier", "async"),
            ("msg", "SA", "API", "submitEvidence(sessionId, windowId, identifier, observedAt)", "sync"),
            ("msg", "API", "SA", "accepted / rejected", "reply"),
            ("end",),
            ("opt", "instructor pauses the session"),
            ("msg", "INS", "MA", "pauseSession()", "sync"),
            ("msg", "MA", "BLE", "stopAdvertising()", "sync"),
            ("msg", "MA", "API", "updateSessionState(PAUSED)", "sync"),
            ("msg", "INS", "MA", "resumeSession()", "sync"),
            ("msg", "MA", "BLE", "startAdvertising()", "sync"),
            ("msg", "MA", "API", "updateSessionState(ACTIVE)", "sync"),
            ("end",),
            ("msg", "INS", "MA", "endSession()", "sync"),
            ("msg", "MA", "BLE", "stopAdvertising()", "sync"),
            ("msg", "MA", "API", "endSession(sessionId)", "sync"),
            ("msg", "API", "API", "evaluate attendance records", "sync"),
            ("msg", "API", "MA", "session attendance summary", "reply"),
        ],
    },
]

# --------------------------------------------------------------------------
# 3.4.3 Dynamic model: state machines
# --------------------------------------------------------------------------
# states: (id, label, [internal activities])
# transitions: (src, dst, trigger, guard, effect); "[*]" = initial / final

STATE_MACHINES = [
    {
        "file": "Fig11_SM_Attendance_Record",
        "title": "Figure 11. State Machine Diagram: Attendance Record Lifecycle",
        "context": "AttendanceRecord",
        "scenario": "SCN-01, SCN-02",
        "states": [
            ("PENDING", "Pending", ["entry / collect evidence for verification windows"]),
            ("VERIFIED", "Verified", []),
            ("REVIEW_REQUIRED", "Review Required", ["entry / notify instructor"]),
            ("MANUALLY_APPROVED", "Manually Approved", ["entry / write audit entry"]),
            ("REJECTED", "Rejected", ["entry / write audit entry"]),
        ],
        "transitions": [
            ("[*]", "PENDING", "session started", "student enrolled", ""),
            ("PENDING", "VERIFIED", "evidence evaluated", "validEvidence >= requiredCount", ""),
            ("PENDING", "REVIEW_REQUIRED", "evidence evaluated", "validEvidence < requiredCount", ""),
            ("REVIEW_REQUIRED", "VERIFIED", "late valid evidence synchronized", "threshold satisfied", ""),
            ("REVIEW_REQUIRED", "MANUALLY_APPROVED", "instructor approves", "", "record AttendanceReview"),
            ("REVIEW_REQUIRED", "REJECTED", "instructor rejects", "", "record AttendanceReview"),
            ("VERIFIED", "[*]", "attendance period closed", "", ""),
            ("MANUALLY_APPROVED", "[*]", "attendance period closed", "", ""),
            ("REJECTED", "[*]", "attendance period closed", "", ""),
        ],
    },
    {
        "file": "Fig12_SM_Physical_Master",
        "title": "Figure 12. State Machine Diagram: Physical Master Operational States",
        "context": "PhysicalMaster",
        "scenario": "SCN-07, SCN-08",
        "states": [
            ("Provisioning", "Provisioning", ["do / await registration by Institution Admin"]),
            ("Connecting", "Connecting", ["do / establish network connection"]),
            ("ConfigSync", "Configuration Sync", ["do / synchronize schedule, policy and time"]),
            ("Ready", "Ready", ["do / report status"]),
            ("Broadcasting", "Broadcasting", ["do / broadcast window identifier"]),
            ("OfflineOperation", "Offline Operation", ["do / broadcast scheduled windows", "do / retry connection"]),
            ("SafeHold", "Safe Hold", ["entry / stop broadcasting", "do / display fault on screen"]),
        ],
        "transitions": [
            ("[*]", "Provisioning", "power on", "", ""),
            ("Provisioning", "Connecting", "device registered", "", ""),
            ("Connecting", "ConfigSync", "connection established", "", ""),
            ("Connecting", "SafeHold", "connection timeout", "no valid schedule or reliable time", ""),
            ("ConfigSync", "Ready", "synchronization completed", "", ""),
            ("ConfigSync", "SafeHold", "synchronization failed", "no valid configuration", ""),
            ("Ready", "Broadcasting", "verification window starts", "", ""),
            ("Broadcasting", "Ready", "verification window ends", "", ""),
            ("Ready", "OfflineOperation", "connection lost", "valid schedule and reliable time", ""),
            ("Broadcasting", "OfflineOperation", "connection lost", "valid schedule and reliable time", ""),
            ("OfflineOperation", "ConfigSync", "connection restored", "", ""),
            ("OfflineOperation", "SafeHold", "time or schedule invalid", "", ""),
            ("SafeHold", "Connecting", "conditions restored", "", ""),
            ("Ready", "[*]", "device decommissioned", "", ""),
        ],
    },
]
