import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const work = defineCollection({
	loader: glob({ base: './src/content/work', pattern: '*.md' }),
	schema: z.object({
		title: z.string().min(1),
		description: z.string().min(1),
		category: z.string().min(1),
		period: z.string().optional(),
		featured: z.boolean(),
		draft: z.boolean(),
		order: z.number().int(),
	}),
});

const date = z.union([z.date(), z.iso.date().transform((value) => new Date(value))]);

const writing = defineCollection({
	loader: glob({ base: './src/content/writing', pattern: '*.md' }),
	schema: z.object({
		title: z.string().trim().min(1),
		description: z.string().trim().min(1),
		publishedAt: date,
		updatedAt: date.optional(),
		tags: z.array(z.string().trim().min(1)),
		draft: z.boolean(),
	}),
});

export const collections = { work, writing };
