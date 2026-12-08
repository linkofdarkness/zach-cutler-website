import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import {usePluginData} from '@docusaurus/useGlobalData';
import HomepageFeatures from '@site/src/components/HomepageFeatures';

import styles from './index.module.css';

type RecentPost = {title: string; date: string; permalink: string};

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  timeZone: 'UTC',
});

function HomepageHeader() {
  return (
    <header className={styles.hero}>
      <div className={`container ${styles.heroGrid}`}>
        <div className={styles.heroText}>
          <Heading as="h1" className={styles.heroTitle}>
            hey, I&apos;m <span className={styles.highlight}>Zach</span>.
          </Heading>
          <p className={styles.heroLead}>
            I write software for a living and write about it for fun. This is
            my notebook: things I built, things I broke, and the fixes I figured
            out way too late at night.
          </p>
          <p className={styles.heroAside}>
            Mostly .NET, Angular, React, a little Swift, and a lot of tinkering
            with automation.
          </p>
          <div className={styles.heroActions}>
            <Link className="button button--primary button--lg" to="/blog">
              read the latest →
            </Link>
            <Link className={styles.textLink} to="/about">
              more about me
            </Link>
          </div>
        </div>
        <figure className={styles.polaroid}>
          <img src="/img/profile-image.webp" alt="Portrait of Zach Cutler" />
          <figcaption className="zc-note">that&apos;s me ↑</figcaption>
        </figure>
      </div>
    </header>
  );
}

function RecentWriting(): ReactNode {
  const {posts} = usePluginData('recent-posts') as {posts: RecentPost[]};
  if (!posts?.length) {
    return null;
  }
  return (
    <section className={`container ${styles.recent}`}>
      <p className={styles.eyebrow}>recent writing</p>
      <ul className={styles.postList}>
        {posts.map((post) => (
          <li key={post.permalink} className={styles.postRow}>
            <time className={styles.postDate} dateTime={post.date}>
              {dateFormat.format(new Date(post.date)).toLowerCase()}
            </time>
            <Link className={styles.postTitle} to={post.permalink}>
              {post.title}
            </Link>
            {post.permalink.endsWith('/welcome') ? (
              <span className="zc-note">← start here</span>
            ) : null}
          </li>
        ))}
      </ul>
      <Link className={styles.textLink} to="/blog">
        all posts →
      </Link>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      description="Zach Cutler — Software developer with 10+ years of experience in ASP.NET, Angular, React, Blazor, iOS, and more. Tech blog and portfolio.">
      <HomepageHeader />
      <main>
        <RecentWriting />
        <HomepageFeatures />
      </main>
    </Layout>
  );
}
