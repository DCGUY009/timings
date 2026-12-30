import type { Routine } from '../types';

export const DEFAULT_ROUTINES: Routine[] = [
  {
    id: 'shambhavi-mahamudra-kriya',
    name: 'Shambhavi Mahamudra Kriya',
    description: 'An energy practice taught by Isha Foundation: preparatory asanas, pranayama, AUM chanting and meditation.',
    category: 'Focus',
    steps: [
      {
        id: 'smk-1',
        name: 'Patangasana (Butterfly Pose)',
        description: 'Sit straight, bring soles of feet together, and flap thighs gently to loosen up hip joints.',
        duration: 120,
        cue: 'single-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-2',
        name: 'Shishupalasana (Rock Baby - Right)',
        description: 'Cradle your right leg in your arms and rock it side-to-side gently to flex the pelvic region.',
        duration: 120,
        cue: 'single-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-3',
        name: 'Shishupalasana (Rock Baby - Left)',
        description: 'Cradle your left leg in your arms and rock it side-to-side gently to flex the pelvic region.',
        duration: 120,
        cue: 'single-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-4',
        name: 'Nadi Vibhajan (Cat Stretch)',
        description: 'Get on all fours. Arch and hollow the spine rhythmically (3 sets of 10 reps, 10s per rep).',
        duration: 15,
        cue: 'single-chime',
        type: 'interval',
        stepFormat: 'reps',
        sets: 3,
        reps: 10,
        repPace: 10
      },
      {
        id: 'smk-4-rest',
        name: 'Rest',
        description: 'Relax and settle your breath after Cat Stretch.',
        duration: 30,
        cue: 'single-chime',
        type: 'rest',
        stepFormat: 'duration'
      },
      {
        id: 'smk-5',
        name: 'Sukha Kriya (Alternate Nostril)',
        description: 'Sit cross-legged with an erect spine. Effortlessly alternate breathing through left and right nostrils.',
        duration: 360,
        cue: 'double-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-6',
        name: 'AUM Chanting',
        description: 'Take a deep breath and chant AUM on the exhalation. Speak Aaa, Uuuu, and Mmmm equally.',
        duration: 3,
        cue: 'single-chime',
        type: 'work',
        stepFormat: 'audio-loop',
        reps: 21
      },
      {
        id: 'smk-7',
        name: 'Vipareeta Swasa (Belly Breath)',
        description: 'Engage in rapid, fast-paced belly breathing to energize the system.',
        duration: 210,
        cue: 'single-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-8',
        name: 'Bandhas (Muscular Locks)',
        description: 'Engage pelvic floor (Mula), lower abdomen (Uddiyana), and throat lock (Jalandhara) on breath retention.',
        duration: 90,
        cue: 'single-chime',
        type: 'flow',
        stepFormat: 'duration'
      },
      {
        id: 'smk-9',
        name: 'Shambhavi Mudra (Meditation)',
        description: 'Sit in stillness. Tilt head slightly up, eyes closed, focus soft inner gaze between eyebrows.',
        duration: 330,
        cue: 'double-chime',
        type: 'flow',
        stepFormat: 'duration'
      }
    ],
    checklist: [
      { id: 'smk-cl-1', label: 'Empty stomach (4 hours since last meal)', checked: false },
      { id: 'smk-cl-2', label: 'Glasses off', checked: false },
      { id: 'smk-cl-3', label: 'Quiet space facing East (or North)', checked: false },
      { id: 'smk-cl-4', label: 'Spine erect and posture comfortable', checked: false }
    ]
  },
  {
    id: 'deep-work-block',
    name: 'Deep Work Block',
    description: 'Two long focus blocks with breaks, and time to plan first and wrap up after.',
    category: 'Focus',
    steps: [
      {
        id: 'dw-1',
        name: 'Plan',
        description: 'Write down what is on your mind, then your goals for this block.',
        duration: 300, // 5 min
        cue: 'single-chime',
        type: 'work'
      },
      {
        id: 'dw-2',
        name: 'Main task',
        description: 'Work only on your most important task. Close the tabs you do not need.',
        duration: 1500, // 25 min
        cue: 'double-chime',
        type: 'work'
      },
      {
        id: 'dw-3',
        name: 'Break',
        description: 'Stand up, get some water, and look at something far away.',
        duration: 300, // 5 min
        cue: 'single-chime',
        type: 'rest'
      },
      {
        id: 'dw-4',
        name: 'Main task, continued',
        description: 'Carry on where you left off. No email, chat or phone.',
        duration: 2100, // 35 min
        cue: 'double-chime',
        type: 'work'
      },
      {
        id: 'dw-5',
        name: 'Stretch',
        description: 'Step away and gently stretch your neck and shoulders.',
        duration: 300, // 5 min
        cue: 'single-chime',
        type: 'rest'
      },
      {
        id: 'dw-6',
        name: 'Wrap up',
        description: 'Review what you did, note anything blocking you, and close your tabs.',
        duration: 600, // 10 min
        cue: 'single-chime',
        type: 'work'
      }
    ],
    checklist: [
      { id: 'dw-ec-1', label: 'Distracting tabs closed', checked: false },
      { id: 'dw-ec-2', label: 'Chat apps set to away', checked: false },
      { id: 'dw-ec-3', label: 'Headphones ready', checked: false },
      { id: 'dw-ec-4', label: 'Water bottle at desk', checked: false }
    ]
  },
  {
    id: 'sunrise-activation',
    name: 'Sunrise Activation',
    description: 'Water, light stretching and breathing to start the day.',
    category: 'Morning',
    steps: [
      {
        id: 'sa-1',
        name: 'Drink water',
        description: 'Slowly drink a large glass of water while standing.',
        duration: 120, // 2 min
        cue: 'single-chime',
        type: 'flow'
      },
      {
        id: 'sa-2',
        name: 'Joint warm-up',
        description: 'Slow circles with your neck, shoulders and knees.',
        duration: 180, // 3 min
        cue: 'single-chime',
        type: 'flow'
      },
      {
        id: 'sa-3',
        name: 'Alternate nostril breathing',
        description: 'Breathe in slowly through the left nostril, close, hold, and release through the right.',
        duration: 300, // 5 min
        cue: 'double-chime',
        type: 'flow'
      },
      {
        id: 'sa-4',
        name: 'Breath holds',
        description: 'Inhale deeply, hold with relaxed shoulders, then exhale with a long hum.',
        duration: 150, // 2m 30s
        cue: 'single-chime',
        type: 'rest'
      },
      {
        id: 'sa-5',
        name: 'Sit still',
        description: 'Sit quietly and let your breath settle.',
        duration: 300, // 5 min
        cue: 'double-chime',
        type: 'rest'
      }
    ],
    checklist: [
      { id: 'sa-ec-1', label: 'Glass of water ready', checked: false },
      { id: 'sa-ec-2', label: 'Quiet space with natural light', checked: false },
      { id: 'sa-ec-3', label: 'Comfortable loose clothing', checked: false },
      { id: 'sa-ec-4', label: 'Barefoot or thin socks', checked: false }
    ]
  },
  {
    id: 'kettlebell-hiit',
    name: 'Kettlebell HIIT',
    description: 'Strength and conditioning for your core and lower body.',
    category: 'Workout',
    steps: [
      {
        id: 'kb-1',
        name: 'Warm-up',
        description: 'Light mobility and easy cardio.',
        duration: 300, // 5 min
        cue: 'single-chime',
        type: 'interval'
      },
      {
        id: 'kb-2',
        name: 'Two-handed swings',
        description: 'Hinge at the hips and drive the bell to chest height. Keep your core tight.',
        duration: 900, // 15 min
        cue: 'double-chime',
        type: 'interval'
      },
      {
        id: 'kb-3',
        name: 'Goblet squats and lunges',
        description: 'Hold the bell close to your chest, sit back, and push through your heels.',
        duration: 1200, // 20 min
        cue: 'double-chime',
        type: 'interval'
      },
      {
        id: 'kb-4',
        name: 'Cool down',
        description: 'Lie on your back and breathe slowly into your belly.',
        duration: 300, // 5 min
        cue: 'single-chime',
        type: 'rest'
      }
    ],
    checklist: [
      { id: 'kb-ec-1', label: 'Non-slip floor', checked: false },
      { id: 'kb-ec-2', label: '2 m x 2 m of clear space', checked: false },
      { id: 'kb-ec-3', label: 'Kettlebell handle is dry and secure', checked: false },
      { id: 'kb-ec-4', label: 'Towel nearby', checked: false }
    ]
  },
  {
    id: 'morning-stretching',
    name: 'Morning Stretching',
    description: 'Loosen your neck and shoulders, then breathe.',
    category: 'Flexibility',
    steps: [
      {
        id: 'ms-1',
        name: 'Neck rolls',
        description: 'Roll your neck slowly from left to right. Sit tall and drop your shoulders.',
        duration: 60, // 1:00
        cue: 'single-chime',
        type: 'work'
      },
      {
        id: 'ms-2',
        name: 'Shoulder stretch',
        description: 'Interlace your fingers behind your back, open your chest, and draw your shoulder blades together.',
        duration: 120, // 2:00
        cue: 'double-chime',
        type: 'work'
      },
      {
        id: 'ms-3',
        name: 'Deep breathing',
        description: 'Slow, deep breaths.',
        duration: 300,
        cue: 'silent',
        type: 'rest'
      }
    ],
    checklist: [
      { id: 'ms-ec-1', label: 'Yoga mat or carpet', checked: false },
      { id: 'ms-ec-2', label: 'Quiet room', checked: false },
      { id: 'ms-ec-3', label: 'Posture checked in a mirror', checked: false }
    ]
  }
];
