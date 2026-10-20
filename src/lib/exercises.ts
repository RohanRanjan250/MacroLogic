export interface Exercise {
  id: string;
  name: string;
  category: 'push' | 'pull' | 'legs';
  muscleGroup: string;
  isUnilateral?: boolean; // trained one side at a time — Gym screen shows separate L/R set rows for these
}

export const EXERCISES: Exercise[] = [
  // ═══════════ PUSH ═══════════
  { id: 'bench_press', name: 'Bench Press', category: 'push', muscleGroup: 'Chest' },
  { id: 'incline_bench', name: 'Incline Bench Press', category: 'push', muscleGroup: 'Upper Chest' },
  { id: 'decline_bench', name: 'Decline Bench Press', category: 'push', muscleGroup: 'Lower Chest' },
  { id: 'ohp', name: 'Overhead Press', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'dumbbell_press', name: 'Dumbbell Press', category: 'push', muscleGroup: 'Chest' },
  { id: 'incline_db_press', name: 'Incline DB Press', category: 'push', muscleGroup: 'Upper Chest' },
  { id: 'arnold_press', name: 'Arnold Press', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'lateral_raise', name: 'Lateral Raise', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'front_raise', name: 'Front Raise', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'tricep_pushdown', name: 'Tricep Pushdown', category: 'push', muscleGroup: 'Triceps' },
  { id: 'skull_crushers', name: 'Skull Crushers', category: 'push', muscleGroup: 'Triceps' },
  { id: 'overhead_tricep', name: 'Overhead Tricep Ext.', category: 'push', muscleGroup: 'Triceps' },
  { id: 'cable_fly', name: 'Cable Fly', category: 'push', muscleGroup: 'Chest' },
  { id: 'pec_deck', name: 'Pec Deck', category: 'push', muscleGroup: 'Chest' },
  { id: 'dips', name: 'Dips', category: 'push', muscleGroup: 'Chest/Triceps' },
  { id: 'cable_chest_press', name: 'Cable Chest Press', category: 'push', muscleGroup: 'Chest' },
  { id: 'dumbbell_fly', name: 'Dumbbell Fly', category: 'push', muscleGroup: 'Chest' },
  { id: 'cable_lateral_raise', name: 'Cable Lateral Raise', category: 'push', muscleGroup: 'Shoulders', isUnilateral: true },
  { id: 'machine_shoulder_press', name: 'Machine Shoulder Press', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'cable_overhead_tricep', name: 'Cable Overhead Tricep Ext.', category: 'push', muscleGroup: 'Triceps' },
  { id: 'dumbbell_kickback', name: 'Dumbbell Kickback', category: 'push', muscleGroup: 'Triceps', isUnilateral: true },
  { id: 'close_grip_bench', name: 'Close-Grip Bench Press', category: 'push', muscleGroup: 'Triceps' },
  { id: 'dumbbell_shoulder_press', name: 'Dumbbell Shoulder Press', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'incline_dumbbell_fly', name: 'Incline Dumbbell Fly', category: 'push', muscleGroup: 'Upper Chest' },
  { id: 'decline_dumbbell_press', name: 'Decline Dumbbell Press', category: 'push', muscleGroup: 'Lower Chest' },
  { id: 'chest_press_machine', name: 'Chest Press Machine', category: 'push', muscleGroup: 'Chest' },
  { id: 'cable_front_raise', name: 'Cable Front Raise', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'machine_lateral_raise', name: 'Machine Lateral Raise', category: 'push', muscleGroup: 'Shoulders' },
  { id: 'tate_press', name: 'Dumbbell Tate Press', category: 'push', muscleGroup: 'Triceps' },

  // ═══════════ PULL ═══════════
  { id: 'deadlift', name: 'Deadlift', category: 'pull', muscleGroup: 'Back' },
  { id: 'barbell_row', name: 'Barbell Row', category: 'pull', muscleGroup: 'Back' },
  { id: 'pullups', name: 'Pull-ups', category: 'pull', muscleGroup: 'Lats' },
  { id: 'chin_ups', name: 'Chin-ups', category: 'pull', muscleGroup: 'Lats/Biceps' },
  { id: 'lat_pulldown', name: 'Lat Pulldown', category: 'pull', muscleGroup: 'Lats' },
  { id: 'cable_row', name: 'Cable Row', category: 'pull', muscleGroup: 'Back' },
  { id: 'dumbbell_row', name: 'Dumbbell Row', category: 'pull', muscleGroup: 'Back' },
  { id: 't_bar_row', name: 'T-Bar Row', category: 'pull', muscleGroup: 'Back' },
  { id: 'face_pull', name: 'Face Pull', category: 'pull', muscleGroup: 'Rear Delts' },
  { id: 'reverse_fly', name: 'Reverse Fly', category: 'pull', muscleGroup: 'Rear Delts' },
  { id: 'barbell_curl', name: 'Barbell Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'hammer_curl', name: 'Hammer Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'preacher_curl', name: 'Preacher Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'concentration_curl', name: 'Concentration Curl', category: 'pull', muscleGroup: 'Biceps', isUnilateral: true },
  { id: 'shrugs', name: 'Shrugs', category: 'pull', muscleGroup: 'Traps' },
  { id: 'single_arm_lat_pulldown', name: 'Single-Arm Lat Pulldown', category: 'pull', muscleGroup: 'Lats', isUnilateral: true },
  { id: 'chest_supported_row', name: 'Chest-Supported Row', category: 'pull', muscleGroup: 'Back' },
  { id: 'straight_arm_pulldown', name: 'Straight-Arm Pulldown', category: 'pull', muscleGroup: 'Lats' },
  { id: 'cable_curl', name: 'Cable Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'incline_db_curl', name: 'Incline DB Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'dumbbell_shrugs', name: 'Dumbbell Shrugs', category: 'pull', muscleGroup: 'Traps' },
  { id: 'cable_shrugs', name: 'Cable Shrugs', category: 'pull', muscleGroup: 'Traps' },
  { id: 'reverse_pec_deck', name: 'Reverse Pec Deck', category: 'pull', muscleGroup: 'Rear Delts' },
  { id: 'single_arm_pullover', name: 'Single-Arm Dumbbell Pullover', category: 'pull', muscleGroup: 'Lats', isUnilateral: true },
  { id: 'single_arm_cable_row', name: 'Single-Arm Cable Row', category: 'pull', muscleGroup: 'Back', isUnilateral: true },
  { id: 'seated_machine_row', name: 'Seated Machine Row', category: 'pull', muscleGroup: 'Back' },
  { id: 'assisted_pullup', name: 'Assisted Pull-Up Machine', category: 'pull', muscleGroup: 'Lats' },
  { id: 'cable_rope_hammer_curl', name: 'Cable Rope Hammer Curl', category: 'pull', muscleGroup: 'Biceps' },
  { id: 'dumbbell_curl', name: 'Dumbbell Curl', category: 'pull', muscleGroup: 'Biceps' },

  // ═══════════ LEGS ═══════════
  { id: 'squat', name: 'Squat', category: 'legs', muscleGroup: 'Quads' },
  { id: 'front_squat', name: 'Front Squat', category: 'legs', muscleGroup: 'Quads' },
  { id: 'leg_press', name: 'Leg Press', category: 'legs', muscleGroup: 'Quads' },
  { id: 'hack_squat', name: 'Hack Squat', category: 'legs', muscleGroup: 'Quads' },
  { id: 'rdl', name: 'Romanian Deadlift', category: 'legs', muscleGroup: 'Hamstrings' },
  { id: 'leg_curl', name: 'Leg Curl', category: 'legs', muscleGroup: 'Hamstrings' },
  { id: 'leg_extension', name: 'Leg Extension', category: 'legs', muscleGroup: 'Quads' },
  { id: 'bulgarian_split', name: 'Bulgarian Split Squat', category: 'legs', muscleGroup: 'Quads/Glutes', isUnilateral: true },
  { id: 'calf_raise', name: 'Calf Raise', category: 'legs', muscleGroup: 'Calves' },
  { id: 'seated_calf', name: 'Seated Calf Raise', category: 'legs', muscleGroup: 'Calves' },
  { id: 'hip_thrust', name: 'Hip Thrust', category: 'legs', muscleGroup: 'Glutes' },
  { id: 'lunges', name: 'Lunges', category: 'legs', muscleGroup: 'Quads', isUnilateral: true },
  { id: 'sumo_deadlift', name: 'Sumo Deadlift', category: 'legs', muscleGroup: 'Glutes/Hamstrings' },
  { id: 'goblet_squat', name: 'Goblet Squat', category: 'legs', muscleGroup: 'Quads' },
  { id: 'glute_bridge', name: 'Glute Bridge', category: 'legs', muscleGroup: 'Glutes' },
  { id: 'dumbbell_squat', name: 'Dumbbell Squat', category: 'legs', muscleGroup: 'Quads' },
  { id: 'dumbbell_rdl', name: 'Dumbbell RDL', category: 'legs', muscleGroup: 'Hamstrings' },
  { id: 'single_leg_rdl', name: 'Single-Leg RDL', category: 'legs', muscleGroup: 'Hamstrings', isUnilateral: true },
  { id: 'cable_pull_through', name: 'Cable Pull-Through', category: 'legs', muscleGroup: 'Hamstrings/Glutes' },
  { id: 'dumbbell_hip_thrust', name: 'Dumbbell Hip Thrust', category: 'legs', muscleGroup: 'Glutes' },
  { id: 'cable_kickback', name: 'Cable Glute Kickback', category: 'legs', muscleGroup: 'Glutes', isUnilateral: true },
  { id: 'dumbbell_calf_raise', name: 'Dumbbell Calf Raise', category: 'legs', muscleGroup: 'Calves' },
  { id: 'leg_press_calf_raise', name: 'Leg Press Calf Raise', category: 'legs', muscleGroup: 'Calves' },
  { id: 'dumbbell_step_ups', name: 'Dumbbell Step-Ups', category: 'legs', muscleGroup: 'Quads/Glutes', isUnilateral: true },
  { id: 'abductor_machine', name: 'Abductor Machine', category: 'legs', muscleGroup: 'Glutes' },
  { id: 'standing_cable_calf_raise', name: 'Standing Cable Calf Raise', category: 'legs', muscleGroup: 'Calves' },
];

export function getExercisesByCategory(category: 'push' | 'pull' | 'legs'): Exercise[] {
  return EXERCISES.filter(e => e.category === category);
}

export function getExerciseById(id: string): Exercise | undefined {
  return EXERCISES.find(e => e.id === id);
}

// Group exercises by muscle group for the exercise picker modal
export function getExercisesByMuscle(category: 'push' | 'pull' | 'legs'): Map<string, Exercise[]> {
  const exercises = getExercisesByCategory(category);
  const grouped = new Map<string, Exercise[]>();
  for (const ex of exercises) {
    if (!grouped.has(ex.muscleGroup)) grouped.set(ex.muscleGroup, []);
    grouped.get(ex.muscleGroup)!.push(ex);
  }
  return grouped;
}

export type BodySegment = 'rightArm' | 'leftArm' | 'trunk' | 'rightLeg' | 'leftLeg';

// Best-effort mapping from an InBody segment to the muscle groups in our own
// catalog — arms/legs favor unilateral exercises first (they let someone
// train the lagging side directly), trunk falls back to chest since the
// catalog has no dedicated core category.
export function getExercisesForSegment(segment: BodySegment): Exercise[] {
  const filterByMuscle = (category: Exercise['category'], muscleSubstrings: string[]) =>
    getExercisesByCategory(category).filter(e => muscleSubstrings.some(m => e.muscleGroup.includes(m)));

  let matches: Exercise[];
  switch (segment) {
    case 'rightArm':
    case 'leftArm':
      matches = [...filterByMuscle('pull', ['Biceps']), ...filterByMuscle('push', ['Triceps'])];
      break;
    case 'rightLeg':
    case 'leftLeg':
      matches = filterByMuscle('legs', ['Quads', 'Hamstrings', 'Glutes']);
      break;
    case 'trunk':
    default:
      matches = filterByMuscle('push', ['Chest']);
      break;
  }

  // Unilateral exercises first — they're the ones that actually let someone
  // put extra work into one specific side.
  return matches.sort((a, b) => (b.isUnilateral ? 1 : 0) - (a.isUnilateral ? 1 : 0));
}
