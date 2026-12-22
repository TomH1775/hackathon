import {radarApi} from './api.mjs'

const IS_TEST = /test|quiz|exam|midterm|final\b/i
const TEST_GROUP = /^(assessments?|tests?|quizzes|exams?)\b/i
const NOT_A_TEST = /review|study guide|test day/i
export const coverageKey = (courseId, testId) => `coverage:${courseId}:${testId}`

// Tests and quizzes not yet due, soonest first.
export function upcomingTests(course, now = new Date()) {
  return tests(course).filter(a => Date.parse(a.due_at) > now.getTime())
}

// The latest test already taken, shown when nothing is coming up.
export function lastTest(course, now = new Date()) {
  return tests(course).filter(a => Date.parse(a.due_at) <= now.getTime()).at(-1)
}

const tests = course => course.assignment_groups
  .flatMap(g => g.assignments.filter(a => (IS_TEST.test(a.name) || TEST_GROUP.test(g.name)) && !NOT_A_TEST.test(a.name)))
  .filter(a => a.due_at && !a.omit_from_final_grade)
  .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))

export const requestCoverage = ({api, course, testId, ...io}) => radarApi({api, ...io}).coverage(course, testId)
