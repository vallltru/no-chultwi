package com.nochultwi.backend.domain.course.controller;

import com.nochultwi.backend.domain.course.dto.AdminCourseDto;
import com.nochultwi.backend.domain.course.dto.AdminSessionDto;
import com.nochultwi.backend.domain.course.service.AdminCourseService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/v1/admin/courses")
@RequiredArgsConstructor
public class AdminCourseController {

    private final AdminCourseService adminCourseService;

    @GetMapping
    public ResponseEntity<List<AdminCourseDto>> getCourses() {
        return ResponseEntity.ok(adminCourseService.getCourses());
    }

    @GetMapping("/{courseId}/sessions")
    public ResponseEntity<List<AdminSessionDto>> getCourseSessions(
            @PathVariable String courseId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(adminCourseService.getCourseSessions(courseId, from, to));
    }
}
