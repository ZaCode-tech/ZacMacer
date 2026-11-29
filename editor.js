// Modo Editor ZacFurniture — ponto de entrada. Os módulos ficam na pasta editor/.
import { load } from './editor/state.js';
import { rebuild, resize } from './editor/scene.js';
import './editor/interact.js';
import './editor/ui.js';
import { applyMode } from './editor/interact.js';
load();
applyMode();
rebuild();
resize();
