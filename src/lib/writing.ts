import { getCollection, type CollectionEntry } from 'astro:content';

export type Article = CollectionEntry<'writing'>;

export async function getPublishedArticles() {
	const articles = await getCollection('writing', ({ data }) => !data.draft);
	return articles.sort((a, b) =>
		b.data.publishedAt.getTime() - a.data.publishedAt.getTime() || a.id.localeCompare(b.id)
	);
}

export function readingMinutes(article: Article) {
	const words = article.body?.match(/\S+/g)?.length ?? 0;
	return Math.max(1, Math.ceil(words / 200));
}

export const articleDate = new Intl.DateTimeFormat('en', {
	dateStyle: 'long',
	timeZone: 'UTC',
});
