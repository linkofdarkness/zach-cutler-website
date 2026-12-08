import React, {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import type {TagWebData, TagWebNode} from '@site/src/plugins/tagWeb';
import styles from './styles.module.css';

type GraphNode = TagWebNode & SimulationNodeDatum & {radius: number};
type GraphLink = SimulationLinkDatum<GraphNode> & {weight: number};

const MIN_HEIGHT = 360;
const MAX_HEIGHT = 540;
const ASPECT = 0.62;
const BASE_RADIUS = 7;
const RADIUS_PER_POST = 6;
const DRAG_THRESHOLD_PX = 4;
const SETTLED_TICKS = 300;
const LABEL_CHAR_WIDTH = 7.4;

function nodeRadius(postCount: number): number {
  return BASE_RADIUS + RADIUS_PER_POST * Math.sqrt(postCount - 1);
}

function collisionRadius(node: GraphNode): number {
  return Math.max(node.radius + 18, (node.label.length * LABEL_CHAR_WIDTH) / 2 + 4);
}

function endpointId(end: GraphLink['source']): string {
  return typeof end === 'object' ? (end as GraphNode).id : String(end);
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function buildGraph(data: TagWebData): {nodes: GraphNode[]; links: GraphLink[]} {
  const nodes = data.nodes.map((node) => ({...node, radius: nodeRadius(node.posts.length)}));
  const links = data.links.map((link) => ({...link}));
  return {nodes, links};
}

function buildNeighbours(links: GraphLink[]): Map<string, Set<string>> {
  const neighbours = new Map<string, Set<string>>();
  for (const link of links) {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    if (!neighbours.has(source)) neighbours.set(source, new Set());
    if (!neighbours.has(target)) neighbours.set(target, new Set());
    neighbours.get(source)!.add(target);
    neighbours.get(target)!.add(source);
  }
  return neighbours;
}

function createSimulation(nodes: GraphNode[], links: GraphLink[]): Simulation<GraphNode, GraphLink> {
  return forceSimulation(nodes)
    .force(
      'link',
      forceLink<GraphNode, GraphLink>(links)
        .id((node) => node.id)
        .distance((link) => 120 - Math.min(link.weight, 3) * 18)
        .strength((link) => 0.08 + 0.12 * link.weight),
    )
    .force('charge', forceManyBody<GraphNode>().strength(-420))
    .force('collide', forceCollide<GraphNode>(collisionRadius).iterations(3))
    .force('x', forceX<GraphNode>().strength(0.04))
    .force('y', forceY<GraphNode>().strength(0.09))
    .force('center', forceCenter(0, 0));
}

type DragState = {node: GraphNode; startX: number; startY: number; moved: boolean};

export default function TagWebGraph({data}: {data: TagWebData}): ReactNode {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const width = useElementWidth(wrapperRef);
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(width * ASPECT)));
  const reducedMotion = usePrefersReducedMotion();

  const {nodes, links} = useMemo(() => buildGraph(data), [data]);
  const simulation = useMemo(() => createSimulation(nodes, links).stop(), [nodes, links]);
  const neighbours = useMemo(() => buildNeighbours(links), [links]);

  const [, setFrame] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const focusId = hoveredId ?? selectedId;
  const selected = nodes.find((node) => node.id === selectedId) ?? null;

  const redraw = useCallback(() => setFrame((frame) => frame + 1), []);

  useEffect(() => {
    if (width === 0) return undefined;
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const keepInside = () => {
      for (const node of nodes) {
        const padX = collisionRadius(node) + 6;
        const padY = node.radius + 22;
        node.x = Math.max(-halfWidth + padX, Math.min(halfWidth - padX, node.x ?? 0));
        node.y = Math.max(-halfHeight + node.radius + 8, Math.min(halfHeight - padY, node.y ?? 0));
      }
    };
    (simulation.force('x') as ReturnType<typeof forceX>).strength(height / width > 0.7 ? 0.12 : 0.06);
    const stop = () => {
      simulation.stop().on('tick', null);
    };
    simulation.alpha(1);
    if (reducedMotion) {
      for (let tick = 0; tick < SETTLED_TICKS; tick += 1) {
        simulation.tick();
        keepInside();
      }
      redraw();
    }
    simulation.on('tick', () => {
      keepInside();
      redraw();
    });
    if (!reducedMotion) simulation.restart();
    return stop;
  }, [simulation, nodes, width, height, reducedMotion, redraw]);

  const toSvgPoint = (event: PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {x: event.clientX - rect.left - width / 2, y: event.clientY - rect.top - height / 2};
  };

  const onPointerDown = (node: GraphNode) => (event: PointerEvent<SVGGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {node, startX: event.clientX, startY: event.clientY, moved: false};
  };

  const onPointerMove = (event: PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (!drag.moved && distance < DRAG_THRESHOLD_PX) return;
    if (!drag.moved) {
      drag.moved = true;
      simulation.alphaTarget(0.3).restart();
    }
    const point = toSvgPoint(event);
    drag.node.fx = point.x;
    drag.node.fy = point.y;
    if (reducedMotion) {
      drag.node.x = point.x;
      drag.node.y = point.y;
      redraw();
    }
  };

  const onPointerUp = (event: PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.moved) {
      drag.node.fx = null;
      drag.node.fy = null;
      simulation.alphaTarget(0);
      if (reducedMotion) simulation.stop();
      return;
    }
    setSelectedId((current) => (current === drag.node.id ? null : drag.node.id));
  };

  const onNodeKeyDown = (node: GraphNode) => (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelectedId((current) => (current === node.id ? null : node.id));
    } else if (event.key === 'Escape') {
      setSelectedId(null);
    }
  };

  const isLit = (id: string) => !focusId || id === focusId || neighbours.get(focusId)?.has(id);
  const isLinkLit = (link: GraphLink) =>
    !focusId || endpointId(link.source) === focusId || endpointId(link.target) === focusId;

  return (
    <div className={styles.stage}>
      <div ref={wrapperRef} className={styles.canvas} style={{height}}>
        {width > 0 && (
          <svg
            ref={svgRef}
            width={width}
            height={height}
            viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
            className={clsx(styles.svg, focusId && styles.hasFocus)}
            role="group"
            aria-label="Blog tags drawn as a web. Tags used on the same post are joined.">
            <g className={styles.links}>
              {links.map((link) => {
                const source = link.source as GraphNode;
                const target = link.target as GraphNode;
                return (
                  <line
                    key={`${source.id}|${target.id}`}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    strokeWidth={1 + link.weight}
                    className={clsx(styles.link, isLinkLit(link) && focusId && styles.linkLit, !isLinkLit(link) && styles.dim)}
                  />
                );
              })}
            </g>
            {nodes.map((node) => (
              <g
                key={node.id}
                transform={`translate(${node.x ?? 0},${node.y ?? 0})`}
                className={clsx(
                  styles.node,
                  node.id === selectedId && styles.selected,
                  node.id === focusId && styles.focused,
                  !isLit(node.id) && styles.dim,
                )}
                tabIndex={0}
                role="button"
                aria-pressed={node.id === selectedId}
                aria-label={`${node.label}, ${node.posts.length} ${node.posts.length === 1 ? 'post' : 'posts'}`}
                onPointerDown={onPointerDown(node)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerEnter={() => setHoveredId(node.id)}
                onPointerLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId(null)}
                onKeyDown={onNodeKeyDown(node)}>
                <circle r={node.radius + 10} className={styles.hitArea} />
                <circle r={node.radius} className={styles.dot} />
                {node.posts.length > 1 && (
                  <text className={styles.count} dy="0.35em">
                    {node.posts.length}
                  </text>
                )}
                <text className={styles.label} y={node.radius + 14}>
                  {node.label}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>
      <TagDetails node={selected} onClose={() => setSelectedId(null)} />
    </div>
  );
}

function TagDetails({node, onClose}: {node: GraphNode | null; onClose: () => void}): ReactNode {
  if (!node) {
    return (
      <aside className={clsx(styles.details, styles.detailsEmpty)} aria-live="polite">
        <span className={styles.hint}>pick a dot ↑</span>
      </aside>
    );
  }
  return (
    <aside className={styles.details} aria-live="polite">
      <div className={styles.detailsHeader}>
        <h3 className={styles.detailsTitle}>{node.label}</h3>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Clear selected tag">
          ×
        </button>
      </div>
      {node.description && <p className={styles.description}>{node.description}</p>}
      <ul className={styles.posts}>
        {node.posts.map((post) => (
          <li key={post.permalink}>
            <Link to={post.permalink}>{post.title}</Link>
          </li>
        ))}
      </ul>
      <Link className={styles.allPosts} to={node.permalink}>
        everything tagged {node.label} →
      </Link>
    </aside>
  );
}
