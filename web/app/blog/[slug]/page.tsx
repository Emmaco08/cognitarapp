import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import BlogPostClient from "@/components/subpages/BlogPostClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublishedBlogPostBySlug, getPublishedBlogPosts } from "@/lib/cms";
import {
  blogPostingJsonLd,
  breadcrumbJsonLd,
  buildMetadata,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);
  if (!post) {
    return buildMetadata({
      title: "Blog",
      description: "CogniTara CBT exam software comparisons and engineering notes.",
      path: "/blog",
    });
  }
  const iso = Number.isNaN(Date.parse(post.date))
    ? "2026-11-28T00:00:00.000Z"
    : new Date(Date.parse(post.date)).toISOString();

  return buildMetadata({
    title: post.title,
    description: post.excerpt,
    path: `/blog/${post.slug}`,
    type: "article",
    publishedTime: iso,
    modifiedTime: iso,
    authors: [post.author || "Emmanuel"],
    ogImagePath: `/blog/${post.slug}/opengraph-image`,
    keywords: [post.category, "offline CBT exam software", "school exam software", "CogniTara"],
  });
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [post, allPosts] = await Promise.all([
    getPublishedBlogPostBySlug(slug),
    getPublishedBlogPosts(),
  ]);
  if (!post) notFound();

  const currentIdx = allPosts.findIndex((p) => p.slug === post.slug);
  const prevPost = currentIdx > 0 ? allPosts[currentIdx - 1] : null;
  const nextPost =
    currentIdx >= 0 && currentIdx < allPosts.length - 1
      ? allPosts[currentIdx + 1]
      : null;

  return (
    <>
      <JsonLd
        data={[
          blogPostingJsonLd(post),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Blog", path: "/blog" },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/blog" />

        <main id="main-content" className="rs-doc-page">
          <BlogPostClient
            post={post}
            allPosts={allPosts}
            prevPost={prevPost}
            nextPost={nextPost}
          />
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
