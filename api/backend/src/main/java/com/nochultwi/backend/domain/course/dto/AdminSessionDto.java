package com.nochultwi.backend.domain.course.dto;

import com.nochultwi.backend.domain.course.entity.Session;

import java.time.LocalDate;
import java.time.OffsetDateTime;

public record AdminSessionDto(
        String sessionId,
        LocalDate date,
        int week,
        int sessionNumber,
        OffsetDateTime openAt,
        OffsetDateTime lateFrom,
        OffsetDateTime closeAt
) {
    public static AdminSessionDto from(Session session) {
        return new AdminSessionDto(
                session.getSessionId(),
                session.getDate(),
                session.getWeek(),
                session.getSessionNumber(),
                session.getOpenAt(),
                session.getLateFrom(),
                session.getCloseAt()
        );
    }
}
