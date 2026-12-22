import { useState } from 'react';
import type { Architecture } from '../core/types';
import { findNode, nodeName } from '../core/graph';
import { TOOLS } from '../data/tools';
import { toolsOf } from './Inspector';
import { WIDGETS } from './widgets/registry';

/** The hands-on tools of some components, opened on the spot instead of on the component's own page. */
export function TryHere({ arch, ids }: { arch: Architecture; ids: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const scenario = arch.scenarios.find((s) => s.id === arch.defaultScenario)!;
  const tools = toolsOf(arch, ids);
  if (!tools.length) return null;
  return (
    <>
      <h3 className="k">Try it yourself</h3>
      <ul className="tool-list here">
        {tools.map(({ tool, id }) => {
          const node = findNode(arch, id)!;
          const { icon, title } = nodeName(node);
          const on = open === tool;
          const Widget = WIDGETS[tool];
          return (
            <li key={tool} className={on ? 'on' : ''}>
              <button aria-expanded={on} onClick={() => setOpen(on ? null : tool)}><b>{TOOLS[tool].name}</b> <span>{TOOLS[tool].hint}</span> <small>in {icon} {title}</small></button>
              {on && Widget && <div className="try-it"><Widget arch={arch} scenario={scenario} node={node} step={null} /></div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
