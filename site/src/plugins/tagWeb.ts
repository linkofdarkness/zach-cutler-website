import type {LoadContext, Plugin} from '@docusaurus/types';

export type TagWebPost = {title: string; permalink: string};

export type TagWebNode = {
  id: string;
  label: string;
  permalink: string;
  description?: string;
  posts: TagWebPost[];
};

export type TagWebLink = {source: string; target: string; weight: number};

export type TagWebData = {nodes: TagWebNode[]; links: TagWebLink[]};

type BlogTag = {label: string; permalink: string; description?: string};
type BlogPost = {metadata: {title: string; permalink: string; tags: BlogTag[]}};
type BlogContent = {blogPosts: BlogPost[]};

function collectNodes(posts: BlogPost[]): TagWebNode[] {
  const nodes = new Map<string, TagWebNode>();
  for (const {metadata} of posts) {
    for (const tag of metadata.tags) {
      const node = nodes.get(tag.permalink) ?? {
        id: tag.permalink,
        label: tag.label,
        permalink: tag.permalink,
        description: tag.description,
        posts: [],
      };
      node.posts.push({title: metadata.title, permalink: metadata.permalink});
      nodes.set(tag.permalink, node);
    }
  }
  return [...nodes.values()];
}

function collectLinks(posts: BlogPost[]): TagWebLink[] {
  const links = new Map<string, TagWebLink>();
  for (const {metadata} of posts) {
    const ids = [...new Set(metadata.tags.map((tag) => tag.permalink))].sort();
    ids.forEach((source, index) => {
      for (const target of ids.slice(index + 1)) {
        const key = `${source}|${target}`;
        const link = links.get(key) ?? {source, target, weight: 0};
        link.weight += 1;
        links.set(key, link);
      }
    });
  }
  return [...links.values()];
}

/**
 * Builds the tag co-occurrence graph from blog post front matter at build time
 * and exposes it via usePluginData('tag-web').
 */
export default function tagWebPlugin(_context: LoadContext): Plugin {
  return {
    name: 'tag-web',
    async allContentLoaded({allContent, actions}) {
      const blog = allContent['docusaurus-plugin-content-blog']?.default as BlogContent | undefined;
      const posts = blog?.blogPosts ?? [];
      const data: TagWebData = {nodes: collectNodes(posts), links: collectLinks(posts)};
      actions.setGlobalData(data);
    },
  };
}
