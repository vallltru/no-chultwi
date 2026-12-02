package com.nochultwi.backend.domain.course.dto;

public record AdminCourseDto(
        String courseId,
        String courseCode,
        String name
) {
    public static AdminCourseDto from(String courseId, SchoolCourseDto schoolCourse) {
        return new AdminCourseDto(
                courseId,
                schoolCourse.courseCode(),
                schoolCourse.name()
        );
    }

    public static AdminCourseDto fallback(String courseId) {
        String courseCode = courseId.contains("-")
                ? courseId.substring(0, courseId.indexOf('-'))
                : courseId;
        return new AdminCourseDto(courseId, courseCode, courseId);
    }
}
