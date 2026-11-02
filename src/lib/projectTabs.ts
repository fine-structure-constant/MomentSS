import type { Project } from '../types'

/** Saving or renaming a task must not reorder the tab strip. */
export const visibleProjects = (projects: Project[]) => projects.filter((project) => !project.archivedAt).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
export function adjacentProject(projects: Project[], closedId: string) {
  const visible = visibleProjects(projects), index = visible.findIndex((project) => project.id === closedId)
  return visible[index + 1] ?? visible[index - 1]
}
