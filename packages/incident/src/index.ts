/**
 * @quoravel/incident
 *
 * Incident management: open incidents, move them through their lifecycle and
 * keep a timeline of status changes and free-form notes.
 */

export type IncidentSeverity = 'sev1' | 'sev2' | 'sev3' | 'sev4';

export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';

export interface IncidentTimelineEntry {
  at: number;
  /** `note` for free-form updates, otherwise the status that was entered. */
  kind: 'note' | IncidentStatus;
  message: string;
  author: string | undefined;
}

export interface Incident {
  id: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  services: string[];
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | undefined;
  timeline: IncidentTimelineEntry[];
}

export interface OpenIncidentInput {
  title: string;
  severity?: IncidentSeverity;
  services?: string[];
  message?: string;
  author?: string;
}

export interface IncidentFilter {
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  service?: string;
}

export interface IncidentManagerOptions {
  now?: () => number;
}

const SEVERITY_ORDER: Record<IncidentSeverity, number> = { sev1: 1, sev2: 2, sev3: 3, sev4: 4 };

export class IncidentManager {
  private readonly incidents = new Map<string, Incident>();
  private readonly now: () => number;
  private nextId = 1;

  constructor(options: IncidentManagerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
  }

  /** Opens an incident in the `investigating` state. */
  open(input: OpenIncidentInput): Incident {
    const at = this.now();
    const incident: Incident = {
      id: `incident-${this.nextId++}`,
      title: input.title,
      severity: input.severity ?? 'sev3',
      status: 'investigating',
      services: [...(input.services ?? [])],
      createdAt: at,
      updatedAt: at,
      resolvedAt: undefined,
      timeline: [
        { at, kind: 'investigating', message: input.message ?? 'Insiden dibuka.', author: input.author },
      ],
    };
    this.incidents.set(incident.id, incident);
    return this.copy(incident);
  }

  /** Moves an incident to `status`, appending the change to its timeline. */
  update(id: string, status: IncidentStatus, message?: string, author?: string): Incident | undefined {
    const incident = this.incidents.get(id);
    if (incident === undefined || incident.status === 'resolved') return undefined;
    const at = this.now();
    incident.status = status;
    incident.updatedAt = at;
    if (status === 'resolved') incident.resolvedAt = at;
    incident.timeline.push({ at, kind: status, message: message ?? `Status: ${status}.`, author });
    return this.copy(incident);
  }

  /** Appends a note without changing the status. */
  note(id: string, message: string, author?: string): Incident | undefined {
    const incident = this.incidents.get(id);
    if (incident === undefined) return undefined;
    const at = this.now();
    incident.updatedAt = at;
    incident.timeline.push({ at, kind: 'note', message, author });
    return this.copy(incident);
  }

  resolve(id: string, message?: string): Incident | undefined {
    return this.update(id, 'resolved', message);
  }

  get(id: string): Incident | undefined {
    const incident = this.incidents.get(id);
    return incident === undefined ? undefined : this.copy(incident);
  }

  /** Incidents matching every provided filter, most severe and newest first. */
  list(filter: IncidentFilter = {}): Incident[] {
    return [...this.incidents.values()]
      .filter(
        (incident) =>
          (filter.status === undefined || incident.status === filter.status) &&
          (filter.severity === undefined || incident.severity === filter.severity) &&
          (filter.service === undefined || incident.services.includes(filter.service)),
      )
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.createdAt - a.createdAt)
      .map((incident) => this.copy(incident));
  }

  private copy(incident: Incident): Incident {
    return {
      ...incident,
      services: [...incident.services],
      timeline: incident.timeline.map((entry) => ({ ...entry })),
    };
  }
}

export function createIncidentManager(options: IncidentManagerOptions = {}): IncidentManager {
  return new IncidentManager(options);
}
