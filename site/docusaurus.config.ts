import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import {afterHoursDark, afterHoursLight} from './src/prism/themes';
import tagWebPlugin from './src/plugins/tagWeb';

const config: Config = {
  title: "Zach Cutler's Tech Blog",
  tagline: 'Software Developer | Web, Mobile & Data',
  favicon: 'img/favicon.ico',

  future: {
    v4: true,
  },

  url: 'https://zachcutler.me',
  baseUrl: '/',

  onBrokenLinks: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  headTags: [
    {
      tagName: 'link',
      attributes: {rel: 'preconnect', href: 'https://fonts.googleapis.com'},
    },
    {
      tagName: 'link',
      attributes: {rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: 'anonymous'},
    },
    {
      tagName: 'meta',
      attributes: {
        name: 'keywords',
        content:
          'Zach Cutler, software engineer, app developer, web development, ASP.NET, Angular, React, Blazor, .NET, C#, SQL, tech blog',
      },
    },
    {
      tagName: 'meta',
      attributes: {
        name: 'author',
        content: 'Zach Cutler',
      },
    },
  ],

  stylesheets: [
    'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Caveat:wght@500;700&family=Figtree:ital,wght@0,400..700;1,400..700&family=JetBrains+Mono:ital,wght@0,400..600;1,400&display=swap',
  ],

  plugins: [
    tagWebPlugin,
    // Exposes the latest blog posts to the homepage via usePluginData('recent-posts').
    function recentPostsPlugin() {
      return {
        name: 'recent-posts',
        async allContentLoaded({allContent, actions}) {
          const blog = allContent['docusaurus-plugin-content-blog']?.default as
            | {blogPosts: {metadata: {title: string; date: Date; permalink: string}}[]}
            | undefined;
          actions.setGlobalData({
            posts: (blog?.blogPosts ?? []).slice(0, 5).map(({metadata}) => ({
              title: metadata.title,
              date: metadata.date,
              permalink: metadata.permalink,
            })),
          });
        },
      };
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: false,
        blog: {
          routeBasePath: 'blog',
          showReadingTime: true,
          blogTitle: "Zach Cutler's Tech Blog",
          blogDescription:
            'Discoveries, projects, and knowledge sharing from a software developer with 10+ years of experience in web and mobile development.',
          blogSidebarTitle: 'Recent Posts',
          blogSidebarCount: 10,
          postsPerPage: 10,
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
            title: "Zach Cutler's Tech Blog",
            description:
              'Discoveries, projects, and knowledge sharing from a software developer.',
            copyright: `Copyright © ${new Date().getFullYear()} Zach Cutler`,
          },
          onInlineTags: 'warn',
          onInlineAuthors: 'ignore',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
        sitemap: {
          changefreq: 'weekly' as const,
          priority: 0.5,
        },
        gtag: undefined,
      } satisfies Preset.Options,
    ],
  ],
  themes: ['@docusaurus/theme-mermaid'],
  markdown: {
    mermaid: true,
  },

  themeConfig: {
    image: 'img/social-card.png',
    metadata: [
      {
        name: 'og:type',
        content: 'website',
      },
      {
        name: 'twitter:card',
        content: 'summary_large_image',
      },
    ],
    colorMode: {
      defaultMode: 'dark',
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'zach',
      items: [
        {to: '/blog', label: 'writing', position: 'left'},
        {to: '/about', label: 'about', position: 'left'},
        {
          href: 'https://github.com/linkofdarkness',
          label: 'github',
          position: 'right',
        },
        {
          href: 'https://linkedin.com/in/zacharytcutler',
          label: 'linkedin',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Site',
          items: [
            {label: 'Blog', to: '/blog'},
            {label: 'About', to: '/about'},
          ],
        },
        {
          title: 'Connect',
          items: [
            {
              label: 'GitHub',
              href: 'https://github.com/linkofdarkness',
            },
            {
              label: 'LinkedIn',
              href: 'https://linkedin.com/in/zacharytcutler',
            },
          ],
        },
        {
          title: 'Subscribe',
          items: [
            {label: 'RSS Feed', href: 'https://zachcutler.me/blog/rss.xml'},
            {label: 'Atom Feed', href: 'https://zachcutler.me/blog/atom.xml'},
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Zach Cutler. Built with Docusaurus.`,
    },
    prism: {
      theme: afterHoursLight,
      darkTheme: afterHoursDark,
      additionalLanguages: ['csharp', 'sql', 'javascript', 'markup', 'bash', 'json', 'swift', 'xml-doc'],
    },
    mermaid: {
      theme: {
        light: 'neutral',
        dark: 'dark',
      },
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
