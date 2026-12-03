package com.nochultwi.backend.domain.attendance.repository;

import com.nochultwi.backend.domain.attendance.entity.AttendanceAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AttendanceAuditLogRepository extends JpaRepository<AttendanceAuditLog, Long> {

    List<AttendanceAuditLog> findBySessionIdAndStudentIdOrderByCorrectedAtAsc(String sessionId, Long studentId);
}
