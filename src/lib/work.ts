import { getCollection } from 'astro:content';

export async function getProjects() {
	const projects = await getCollection('work');
	return projects.sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}
