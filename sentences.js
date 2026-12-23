// Everything the app can say, and every question it can ask.
// This is the file to edit. Run "node tests/logic.js" after a change: it says
// if two sentences can't be told apart by any question.
//
// A question is true for a sentence when the sentence has the question's tag.
// "?tag" means a real person could answer either way, so that answer is ignored
// for that sentence.
// likely: 3 means three times as likely as the others before the first question.
// urgent: offered for checking sooner, because waiting is worse than one extra check.

const SENTENCES = [
  // Urgent
  { say: "It's hard to breathe. Please help now.",  tags: "body breathing breathe ?scared ?nurse ?doctor", likely: 3, urgent: true },
  { say: "I need suction.",                         tags: "body breathing suction ?face", likely: 3, urgent: true },
  { say: "I'm in pain. Please help.",               tags: "body pain ?nurse ?doctor", likely: 6, urgent: true },
  // About the body
  { say: "My chest hurts.",                         tags: "body pain chest ?breathing", urgent: true },
  { say: "My head hurts.",                          tags: "body pain head ?face" },
  { say: "My stomach hurts.",                       tags: "body pain stomach ?sick" },
  { say: "Please check my tube.",                   tags: "body tube ?breathing ?pain" },
  { say: "I'm uncomfortable. Please turn me.",      tags: "body move turn ?pain" },
  { say: "My pillow is wrong. Please fix it.",      tags: "move pillow ?body ?room" },
  { say: "I'm thirsty. Please wet my mouth.",       tags: "body face mouth" },
  { say: "My eyes are dry. I need eye drops.",      tags: "body face eyes ?pain" },
  { say: "My face itches. Please scratch it.",      tags: "body face itch" },
  { say: "I'm cold. Can I have a blanket?",         tags: "body temperature cold ?room" },
  { say: "I'm too hot. Take the blanket off.",      tags: "body temperature hot ?room" },
  { say: "I need the toilet.",                      tags: "body hygiene toilet" },
  { say: "I need to be cleaned up.",                tags: "body hygiene clean" },
  { say: "I feel like throwing up.",                tags: "body sick ?stomach" },
  // About the room
  { say: "Please turn the light off.",              tags: "room light" },
  { say: "It's too loud. Please turn it down.",     tags: "room sound loud" },
  { say: "Can you play some music?",                tags: "room sound fun music" },
  { say: "Can you turn the TV on?",                 tags: "room fun tv ?sound" },
  // About people
  { say: "I want to see my family.",                tags: "people family" },
  { say: "Please get the nurse.",                   tags: "people nurse ?body" },
  { say: "Please get the doctor.",                  tags: "people doctor ?body" },
  { say: "Please stay with me.",                    tags: "people company ?feeling" },
  { say: "I'd like to be alone for a while.",       tags: "people alone" },
  // Things to hear
  { say: "Please tell me how I'm doing.",           tags: "hear health ?body" },
  { say: "What day is it today?",                   tags: "hear date" },
  { say: "Where am I? What happened?",              tags: "hear where ?health" },
  // Feelings
  { say: "I'm scared.",                             tags: "feeling scared" },
  { say: "I love you.",                             tags: "feeling love ?family" },
  { say: "Thank you.",                              tags: "feeling thanks" },
  { say: "I'm okay. Don't worry.",                  tags: "feeling okay ?body" },
  // The way out, for "none of these" and for "I'm tired"
  { say: "Please stop the questions. Ask me another way later.", tags: "stop ?body" },
];

// at: 0 means always ask this first. every: 10 means ask it after 10,
// 20 and 30 answers, and a yes goes straight to the three checks.
// alarm: a yes shows "Check them now" to the caregiver straight away.
const QUESTIONS = [
  { ask: "Is it about your breathing?",             tag: "breathing", at: 0, alarm: true },
  { ask: "Is it about your body?",                  tag: "body" },
  { ask: "Is it about something in the room?",      tag: "room" },
  { ask: "Is it about who is with you?",            tag: "people" },
  { ask: "Do you want to be told something?",       tag: "hear" },
  { ask: "Do you want to share a feeling?",         tag: "feeling" },
  { ask: "Is it about pain?",                       tag: "pain" },
  { ask: "Is it about your face, eyes or mouth?",   tag: "face" },
  { ask: "Is it about washing or the toilet?",      tag: "hygiene" },
  { ask: "Is it about the temperature?",            tag: "temperature" },
  { ask: "Do you want something moved?",            tag: "move" },
  { ask: "Do you want something to pass the time?", tag: "fun" },
  { ask: "Is it about a sound?",                    tag: "sound" },
  { ask: "Do you want to say it's hard to breathe?", tag: "breathe" },
  { ask: "Do you need suction?",                    tag: "suction" },
  { ask: "Is it your chest?",                       tag: "chest" },
  { ask: "Is it your head?",                        tag: "head" },
  { ask: "Is it your stomach?",                     tag: "stomach" },
  { ask: "Is it about a tube?",                     tag: "tube" },
  { ask: "Do you want to be turned?",               tag: "turn" },
  { ask: "Is it about your pillow?",                tag: "pillow" },
  { ask: "Is it about your mouth?",                 tag: "mouth" },
  { ask: "Is it about your eyes?",                  tag: "eyes" },
  { ask: "Is it about an itch?",                    tag: "itch" },
  { ask: "Do you want to be warmer?",               tag: "cold" },
  { ask: "Do you want to be cooler?",               tag: "hot" },
  { ask: "Do you need to use the toilet?",          tag: "toilet" },
  { ask: "Do you need to be washed or changed?",    tag: "clean" },
  { ask: "Do you feel like throwing up?",           tag: "sick" },
  { ask: "Is it about the light?",                  tag: "light" },
  { ask: "Is something too loud?",                  tag: "loud" },
  { ask: "Do you want music?",                      tag: "music" },
  { ask: "Do you want the TV?",                     tag: "tv" },
  { ask: "Do you want to see your family?",         tag: "family" },
  { ask: "Are you asking for the nurse?",           tag: "nurse" },
  { ask: "Are you asking for the doctor?",          tag: "doctor" },
  { ask: "Do you want someone to stay with you?",   tag: "company" },
  { ask: "Do you want to be alone?",                tag: "alone" },
  { ask: "Do you want news about your health?",     tag: "health" },
  { ask: "Do you want to know the date?",           tag: "date" },
  { ask: "Do you want to know where you are?",      tag: "where" },
  { ask: "Do you want to say you're scared?",       tag: "scared" },
  { ask: "Do you want to say I love you?",          tag: "love" },
  { ask: "Do you want to say thank you?",           tag: "thanks" },
  { ask: "Do you want to say you're okay?",         tag: "okay" },
  { ask: "Do you want me to stop asking?",          tag: "stop", every: 10 },
];

// true, false, or null when a real person could answer either way.
const fits = (question, sentence) => {
  const tags = sentence.tags.split(" ");
  return tags.includes(question.tag) || (tags.includes("?" + question.tag) ? null : false);
};

if (typeof module !== "undefined") module.exports = { SENTENCES, QUESTIONS, fits };
