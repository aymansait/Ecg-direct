
/**
 * Region-level activation profiles for the initial
 * normal sinus rhythm teaching model.
 *
 * All times are in milliseconds.
 * These are configurable teaching-model timings,
 * not a validated electrophysiological simulation.
 */

 export const CYCLE_DURATION_MS = 800;

 export const ACTIVATION_PROFILES = {
   SAN_hex_cells: {
     label: 'SA node',
     start: 0,
     end: 5,
     direction: 'radial',
     plateau: 35,
     recovery: 45,
     color: '#ffcf5a',
   },
 
   RA_hex_cells_corrected: {
     label: 'Right atrium',
     start: 5,
     end: 80,
     direction: 'radial',
     plateau: 60,
     recovery: 40,
     color: '#ffb347',
   },
 
   INTERNODAL_1_hex_cells_corrected: {
     label: 'Anterior internodal pathway',
     start: 8,
     end: 48,
     direction: 'vertical',
     plateau: 35,
     recovery: 45,
     color: '#ffd166',
   },
 
   INTERNODAL_MID_hex_cells: {
     label: 'Middle internodal pathway',
     start: 8,
     end: 50,
     direction: 'vertical',
     plateau: 35,
     recovery: 45,
     color: '#ffd166',
   },
 
   INTERNODAL_POST_hex_cells: {
     label: 'Posterior internodal pathway',
     start: 8,
     end: 52,
     direction: 'vertical',
     plateau: 35,
     recovery: 45,
     color: '#ffd166',
   },
 
   BACHMANN_hex_cells_corrected: {
     label: "Bachmann's bundle",
     start: 20,
     end: 65,
     direction: 'horizontal',
     plateau: 35,
     recovery: 45,
     color: '#ffd166',
   },
 
   LA_hex_cells_corrected: {
     label: 'Left atrium',
     start: 35,
     end: 115,
     direction: 'radial',
     plateau: 60,
     recovery: 40,
     color: '#ffb347',
   },
 
   INTERATRIAL_SEPTUM_hex_cells: {
     label: 'Interatrial septum',
     start: 25,
     end: 85,
     direction: 'vertical',
     plateau: 60,
     recovery: 40,
     color: '#ffb347',
   },
 
   AVN_hex_cells_corrected: {
     label: 'AV node',
     start: 45,
     end: 200,
     direction: 'vertical',
     plateau: 40,
     recovery: 60,
     color: '#ffdf75',
   },
 
   HIS_hex_cells_corrected: {
     label: 'Bundle of His',
     start: 200,
     end: 215,
     direction: 'vertical',
     plateau: 35,
     recovery: 55,
     color: '#8de4ff',
   },
 
   LBB_hex_cells_corrected: {
     label: 'Left bundle branch',
     start: 212,
     end: 245,
     direction: 'vertical',
     plateau: 35,
     recovery: 55,
     color: '#8de4ff',
   },
 
   RBB_hex_cells_corrected: {
     label: 'Right bundle branch',
     start: 220,
     end: 250,
     direction: 'vertical',
     plateau: 35,
     recovery: 55,
     color: '#8de4ff',
   },
 
   Purkinje_hex_cells: {
     label: 'Purkinje network',
     start: 235,
     end: 285,
     direction: 'fromApex',
     plateau: 35,
     recovery: 55,
     color: '#8de4ff',
   },
 
   IVS_hex_cells: {
     label: 'Interventricular septum',
     start: 220,
     end: 285,
     direction: 'fromApex',
     plateau: 150,
     recovery: 80,
     color: '#ff765f',
   },
 
   LV_hex_cells: {
     label: 'Left ventricular myocardium',
     start: 260,
     end: 410,
     direction: 'fromApex',
     plateau: 150,
     recovery: 80,
     color: '#ff765f',
   },
 
   RV_hex_cells: {
     label: 'Right ventricular myocardium',
     start: 260,
     end: 405,
     direction: 'fromApex',
     plateau: 150,
     recovery: 80,
     color: '#ff765f',
   },
 };
 