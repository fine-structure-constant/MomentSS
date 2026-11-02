import { describe, expect, it } from 'vitest'
import { adjacentProject, visibleProjects } from './projectTabs'
import type { Project } from '../types'
const project = (id: string, time: number, archive = false): Project => ({ id, name: id, createdAt: time, updatedAt: 9000 - time, ...(archive ? { archivedAt: 1 } : {}) })
describe('stable project tabs', () => {
  it('keeps creation order after saves and hides archived projects', () => {
    expect(visibleProjects([project('c', 3), project('a', 1), project('old', 0, true), project('b', 2)]).map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
  it('chooses the following neighbor, or the previous one at the end', () => {
    const projects = [project('a', 1), project('b', 2), project('c', 3)]
    expect(adjacentProject(projects, 'a')?.id).toBe('b')
    expect(adjacentProject(projects, 'b')?.id).toBe('c')
    expect(adjacentProject(projects, 'c')?.id).toBe('b')
    expect(adjacentProject([project('a', 1)], 'a')).toBeUndefined()
  })
})
