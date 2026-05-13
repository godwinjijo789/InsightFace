# Security Specification - InsightFace Attendance

## Data Invariants
1. A student ID (registerNumber) must be unique.
2. Attendance can only be marked with a valid `studentId` that exists in the `students` collection.
3. Attendance for the same student on the same day can only be marked once within a 1-hour window (to prevent duplicates).
4. Only authorized users can register students or view reports (for simplicity in this demo, we'll allow public reads of students for the camera module but restricted writes).

## The Dirty Dozen Payloads
1. Attempt to create a student with a spoofed `registerNumber`.
2. Attempt to update another student's embeddings.
3. Attempt to mark attendance for a non-existent student.
4. Attempt to mark attendance with a future timestamp.
5. Attempt to mark attendance with a very low confidence score (if enforced).
6. Attempt to inject a massive string into the `name` field.
7. Attempt to delete all attendance records.
8. Attempt to register a student without a mobile number.
9. Attempt to update a student's `registerNumber` after creation.
10. Attempt to mark attendance twice in the same minute.
11. Attempt to inject scripts into the `department` field.
12. Attempt to read the entire `students` collection without filters.

## Test Runner logic
- We will verify `PERMISSION_DENIED` for unauthorized writes and invalid data shapes.
