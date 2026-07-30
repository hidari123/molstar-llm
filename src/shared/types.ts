// Spec types shared between frontend and backend

export interface MvsSpec {
  kind?: 'single' | 'multiple';
  root?: unknown;
  metadata?: {
    title?: string;
    version?: string;
    timestamp?: string;
  };
}

export interface Operation {
  action: string;
  selection?: string | Record<string, unknown>;
  [key: string]: unknown;
}

export interface CommandSpec {
  operations: Operation[];
}

export type Spec = MvsSpec | CommandSpec;

export function isMvsSpec(spec: unknown): spec is MvsSpec {
  return !!spec && typeof spec === 'object' && 'root' in spec;
}

export function isCommandSpec(spec: unknown): spec is CommandSpec {
  return !!spec && typeof spec === 'object' && 'operations' in spec && Array.isArray((spec as CommandSpec).operations);
}

export interface OperationResult {
  action: string;
  success: boolean;
  message?: string;
  applied?: number;
  skipped?: number;
}

export interface ExecResult {
  success: boolean;
  results: OperationResult[];
  error?: string;
}

export interface StructureState {
  label: string;
  components: ComponentState[];
}

export interface ComponentState {
  label: string;
  selector: string;
  isHidden: boolean;
  representations: RepresentationState[];
}

export interface RepresentationState {
  type: string;
  colorTheme: string;
  sizeTheme: string;
  isHidden: boolean;
}

export interface MolStarState {
  structures: StructureState[];
  camera: {
    position: number[];
    target: number[];
    up: number[];
    mode: string;
  };
  canvas: {
    backgroundColor: string;
  };
}

export interface ScreenshotResult {
  image: string; // data URL
  width: number;
  height: number;
}
