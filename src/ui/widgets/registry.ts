import type { ComponentType } from 'react';
import type { Architecture, NodeDef, Scenario, Step } from '../../core/types';

export interface WidgetProps {
  arch: Architecture;
  scenario: Scenario;
  node: NodeDef;
  step: Step | null;
}

/**
 * Interactive widgets, referenced by id from architecture definitions (lesson.widgets).
 * Register new widgets here; an architecture that only uses existing ids needs no UI code.
 */
export const WIDGETS: Record<string, ComponentType<WidgetProps>> = {};

export function registerWidgets(map: Record<string, ComponentType<WidgetProps>>) {
  Object.assign(WIDGETS, map);
}
