import { notFound } from "next/navigation";
import WordPressContentPage from "../../../components/WordPressContentPage/WordPressContentPage";
import { getPageBySlug } from "../../../lib/wordpress";
import { stripHtml } from "../../../lib/utils";
import { isMastheadArchiveSlug } from "../../../lib/mastheads";

export const revalidate = 300;

export function generateStaticParams() { return []; }

type PageProps = { params: Promise<{ slug: string }> };

function validateSlug(slug: string) {
  if (!isMastheadArchiveSlug(slug)) notFound();
  return slug;
}

export async function generateMetadata({ params }: PageProps) {
  const page = await getPageBySlug(validateSlug((await params).slug));
  if (!page) notFound();
  return { title: `${stripHtml(page.title.rendered)} | Brown Political Review` };
}

export default async function ArchivedMasthead({ params }: PageProps) {
  return <WordPressContentPage slug={validateSlug((await params).slug)} />;
}
