import test from 'node:test'
import assert from 'node:assert/strict'
import {fileLinks} from '../fetcher/links.mjs'
import {fetchSnapshot} from '../fetcher/snapshot.mjs'

const O = 'https://school.instructure.com'

test('file links from description HTML', () => {
  const html = `<p><a href="/courses/7/files/101?wrap=1" data-api-endpoint="${O}/api/v1/courses/7/files/101">Unit 3 &amp; notes</a>
    <a href="${O}/files/202/download"><span>Study</span> guide</a>
    <a href="https://evil.example/courses/7/files/303">x</a>
    <a href="/courses/7/pages/intro">page</a>
    <a class="instructure_file_link" title="Slides.pdf" href="/courses/7/files/404"></a>
    <a href="/courses/7/files/101">dup</a></p>`
  assert.deepEqual(fileLinks(html, O), [
    {id: '101', course_id: '7', name: 'Unit 3 & notes'},
    {id: '202', course_id: null, name: 'Study guide'},
    {id: '404', course_id: '7', name: 'Slides.pdf'},
  ])
  assert.deepEqual(fileLinks(null, O), [])
})

test('fetchSnapshot builds a CourseSnapshot without touching the Files list', async () => {
  const calls = []
  const routes = {
    '/api/v1/courses?': [{id: '7', name: 'Biology', course_code: 'BIO', apply_assignment_group_weights: true,
      enrollments: [{type: 'student', computed_current_score: 88.5}]}, {id: '8', access_restricted_by_date: true}],
    '/api/v1/courses/7/assignment_groups?': [{id: '1', name: 'Tests', group_weight: 60, assignments: [
      {id: '11', name: 'Unit 3 test', due_at: '2030-01-10T15:00:00Z', points_possible: 100,
        description: '<a href="/courses/7/files/101">Review sheet</a>', submission: {score: null, excused: false}}]}],
    '/api/v1/courses/7/modules?': [{id: '5', name: 'Unit 3', position: 1}],
    '/api/v1/courses/7/modules/5/items?': [{id: '51', title: 'Review sheet.pdf', type: 'File', content_id: '101'},
      {id: '52', title: 'Lecture.pdf', type: 'File', content_id: 102}],
  }
  const get = async path => {
    calls.push(path)
    assert.ok(!/\/files(\?|$)/.test(path), 'must not call the Files list')
    const key = Object.keys(routes).find(k => path.startsWith(k))
    if (!key) throw Object.assign(Error('404'), {status: 404})
    return structuredClone(routes[key])
  }
  const s = await fetchSnapshot(get, O, new Date('2030-01-01T00:00:00Z'))
  assert.equal(s.schema_version, 1)
  assert.equal(s.courses.length, 1)
  const c = s.courses[0]
  assert.equal(c.current_score, 88.5)
  assert.equal(c.apply_assignment_group_weights, true)
  assert.equal(c.assignment_groups[0].assignments[0].file_ids[0], '101')
  assert.equal(c.modules[0].items.length, 2)
  assert.deepEqual(c.files.map(f => [f.id, f.sources.map(x => x.type)]), [['101', ['assignment', 'module_item']], ['102', ['module_item']]])
  assert.equal(c.files[1].download_url, O + '/courses/7/files/102/download')
  assert.deepEqual(c.errors, [])
})

test('a failing part is recorded, not fatal', async () => {
  const get = async path => {
    if (path.startsWith('/api/v1/courses?')) return [{id: 1, name: 'Math', enrollments: []}]
    if (path.includes('/modules')) throw Object.assign(Error('x'), {status: 403})
    return []
  }
  const c = (await fetchSnapshot(get, O)).courses[0]
  assert.equal(c.id, '1')
  assert.deepEqual(c.errors, ['modules: 403'])
})
