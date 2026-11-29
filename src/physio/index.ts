// The body that breathes with a practice: the simulation (engine) and its sound, which plays
// through the bells' audio so one master, one meter and one clock serve everything heard.
export { Body, type BreathPattern, type PhysioEvent, type PhysioFrame } from './engine.ts';
export { type BodySound, type BreathVoice, bodySound } from './sound.ts';
