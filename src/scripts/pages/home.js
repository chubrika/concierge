import { initHeroHandoff } from '../modules/hero.js';
import { initSections } from '../modules/sections.js';
import { initServices } from '../modules/services.js';

export function initHome() {
  initSections();
  initHeroHandoff();
  initServices();
}
