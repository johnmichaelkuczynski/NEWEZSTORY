import { useEffect } from "react";
import { useLocation } from "wouter";

const SITE_URL = "https://ezstory.xyz";

const pages: Record<string, { title: string; description: string; index: boolean }> = {
  "/": {
    title: "AI Fiction Converter & Long-Form Writing Tool | Zhi Systems",
    description: "Transform non-fiction into compelling fiction and generate coherent long-form writing with advanced AI models.",
    index: true,
  },
  "/fiction-to-nonfiction": {
    title: "Fiction to Non-Fiction AI Converter | Zhi Systems",
    description: "Convert fiction into clear, polished non-fiction and academic-style prose with coherent long-document AI processing.",
    index: true,
  },
  "/book": {
    title: "AI Novel & Long-Form Book Generator | Zhi Systems",
    description: "Generate coherent novels and long-form books with structured outlines, continuity controls, and advanced AI writing models.",
    index: true,
  },
  "/workspace": {
    title: "Writing Workspace | Zhi Systems",
    description: "Manage AI writing projects and long-form content.",
    index: false,
  },
  "/diagnostic": {
    title: "Writing Diagnostics | Zhi Systems",
    description: "Analyze AI writing workflows and output quality.",
    index: false,
  },
  "/administrative": {
    title: "Administrative Analytics | Zhi Systems",
    description: "Administrative visitor analytics.",
    index: false,
  },
};

function setMeta(selector: string, attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = content;
}

export function SeoMetadata() {
  const [location] = useLocation();

  useEffect(() => {
    const page = pages[location] || {
      title: "Zhi Systems AI Writing Studio",
      description: "Advanced AI tools for fiction, non-fiction, and coherent long-form writing.",
      index: false,
    };
    const canonicalUrl = `${SITE_URL}${location === "/" ? "/" : location}`;

    document.title = page.title;
    setMeta('meta[name="description"]', "name", "description", page.description);
    setMeta('meta[name="robots"]', "name", "robots", page.index
      ? "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
      : "noindex, nofollow");
    setMeta('meta[property="og:title"]', "property", "og:title", page.title);
    setMeta('meta[property="og:description"]', "property", "og:description", page.description);
    setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
    setMeta('meta[name="twitter:title"]', "name", "twitter:title", page.title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description", page.description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
  }, [location]);

  return null;
}