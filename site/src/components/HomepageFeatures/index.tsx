import type {ReactNode} from 'react';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type SkillArea = {
  title: string;
  description: ReactNode;
  technologies: string[];
};

const SkillAreas: SkillArea[] = [
  {
    title: 'Web Development',
    description: (
      <>
        Full-stack web development with modern frameworks. Building performant,
        scalable applications from backend APIs to rich interactive frontends.
      </>
    ),
    technologies: [
      'ASP.NET / ASP.NET Core',
      'Angular',
      'React',
      'Blazor',
      'TypeScript',
      'C#',
    ],
  },
  {
    title: 'Mobile Development',
    description: (
      <>
        Cross-platform and native mobile application development, from iOS-first
        experiences to shared codebases that run everywhere.
      </>
    ),
    technologies: [
      'iOS (Objective-C)',
      'Swift',
      'Xamarin',
      '.NET MAUI',
    ],
  },
  {
    title: 'Data & Backend',
    description: (
      <>
        Database design, optimization, and backend systems. Writing efficient
        queries and building reliable data layers that applications depend on.
      </>
    ),
    technologies: [
      'T-SQL',
      'SQL Server',
      'Entity Framework',
      'REST APIs',
      '.NET',
    ],
  },
];

function SkillCard({title, description, technologies}: SkillArea) {
  return (
    <div className={clsx('col col--4')}>
      <div className="skill-card">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
        <div className="tech-tags">
          {technologies.map((tech) => (
            <span key={tech} className="tech-tag">
              {tech}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={clsx(styles.features, 'skills-section')}>
      <div className="container">
        <div style={{marginBottom: '2rem'}}>
          <Heading as="h2">what I work with</Heading>
          <p style={{color: 'var(--zc-muted)'}}>
            10+ years of building software across the full stack
          </p>
        </div>
        <div className="row">
          {SkillAreas.map((props, idx) => (
            <SkillCard key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
