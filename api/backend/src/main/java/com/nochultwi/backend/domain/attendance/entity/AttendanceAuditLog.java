package com.nochultwi.backend.domain.attendance.entity;

import com.nochultwi.backend.global.common.BaseTimeEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(
        name = "attendance_audit_logs",
        indexes = {
                @Index(name = "idx_audit_session_student", columnList = "session_id, student_id"),
                @Index(name = "idx_audit_admin", columnList = "admin_id")
        }
)
public class AttendanceAuditLog extends BaseTimeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "session_id", nullable = false, length = 64)
    private String sessionId;

    @Column(name = "student_id", nullable = false)
    private Long studentId;

    @Column(name = "admin_id", nullable = false)
    private Long adminId;

    @Enumerated(EnumType.STRING)
    @Column(name = "previous_status", nullable = false, length = 20)
    private AttendanceStatus previousStatus;

    @Enumerated(EnumType.STRING)
    @Column(name = "new_status", nullable = false, length = 20)
    private AttendanceStatus newStatus;

    @Column(name = "reason", nullable = false, length = 255)
    private String reason;

    @Column(name = "corrected_at", nullable = false)
    private OffsetDateTime correctedAt;

    @Builder
    public AttendanceAuditLog(String sessionId, Long studentId, Long adminId,
                              AttendanceStatus previousStatus, AttendanceStatus newStatus,
                              String reason, OffsetDateTime correctedAt) {
        this.sessionId = sessionId;
        this.studentId = studentId;
        this.adminId = adminId;
        this.previousStatus = previousStatus;
        this.newStatus = newStatus;
        this.reason = reason;
        this.correctedAt = correctedAt;
    }
}
