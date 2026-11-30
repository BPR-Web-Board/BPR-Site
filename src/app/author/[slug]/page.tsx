import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { formatDate, getArticleLink, stripHtml } from "../../lib/utils";
import { getAllCategories, getAuthorArchive } from "../../lib/wordpress";
import "../../components/WordPressPuzzlePage/content-pages.css";

export const revalidate = 300;

export function generateStaticParams() { return []; }

type PageProps = { params: Promise<{ slug: string }> };

const loadArchive = cache(async (slug: string) => {
  const archive = await getAuthorArchive(slug);
  if (!archive?.posts.length) notFound();
  return archive;
});

export async function generateMetadata({ params }: PageProps) {
  const { name } = await loadArchive((await params).slug);
  return { title: `${stripHtml(name)} | Brown Political Review` };
}

export default async function AuthorPage({ params }: PageProps) {
  const { name, posts } = await loadArchive((await params).slug);
  const categories = await getAllCategories();
  const categoriesById = new Map(categories.map((category) => [category.id, category]));

  return (
    <main className="backend-content-page backend-information-page">
      <h1>{stripHtml(name)}</h1>
      <div className="wordpress-page-content">
        <ul>
          {posts.map((post) => {
            const categories_obj = (post.categories || [])
              .map((id) => categoriesById.get(id))
              .filter((category) => category !== undefined);
            return (
              <li key={post.id}>
                <Link href={getArticleLink({ ...post, categories_obj })}>
                  {stripHtml(post.title.rendered)}
                </Link>
                <div>
                  <time dateTime={post.date}>({formatDate(post.date)})</time>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
