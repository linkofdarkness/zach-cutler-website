import React, {type ReactNode} from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import {usePluginData} from '@docusaurus/useGlobalData';
import type {TagWebData} from '@site/src/plugins/tagWeb';
import styles from './styles.module.css';

export default function TagWeb(): ReactNode {
  const data = usePluginData('tag-web') as TagWebData;
  if (data.nodes.length === 0) {
    return null;
  }
  return (
    <section className={styles.card} aria-labelledby="tag-web-title">
      <header className={styles.header}>
        <h2 id="tag-web-title" className={styles.title}>
          the tag web
        </h2>
        <p className={styles.note}>
          everything i write about, tangled together. drag the dots, click one for its posts.
        </p>
      </header>
      <BrowserOnly fallback={<div className={styles.placeholder} />}>
        {() => {
          const TagWebGraph = require('./TagWebGraph').default;
          return <TagWebGraph data={data} />;
        }}
      </BrowserOnly>
    </section>
  );
}
