/**
 * Four voices for the four companions. Everything is local and canned, no network.
 * Each persona has its own greeting, chips, topic answers, gestures and fallback,
 * so clicking Scout, Lumi, Otto or Bao feels like meeting four different people.
 * (Ids remain scout / nova / atlas / ember; display names are Scout / Lumi / Otto / Bao.)
 */

const pick = (list) => list[Math.floor(Math.random() * list.length)]

function hourLabel(hour) {
  const t = ((hour ?? 12) + 24) % 24
  if (t < 5 || t >= 21) return 'night'
  if (t < 8) return 'dawn'
  if (t < 11) return 'morning'
  if (t < 16) return 'midday'
  if (t < 19) return 'afternoon'
  return 'evening'
}

const weatherOf = (ctx) => (ctx.weather && ctx.weather !== 'clear' ? ctx.weather : 'clear')

const PERSONAS = {
  scout: {
    mood: 'playful',
    greetEmote: 'Jump',
    intros: [
      "Hiya hiya! I'm Scout! You found me, so now we're friends. Wanna play?",
      "Whoa, you clicked me! Best moment of my whole day! Tag, you're it!",
    ],
    places: {
      land: "I was just bouncing across the grass. It's very bouncy!",
      road: 'Ooh, the road! Perfect racing line. Ready, set...',
      car: 'A CAR! Can I honk it? Please say I can honk it.',
      house: "Knock knock! Nobody's home. I checked three times.",
      forest: "Hide and seek in the trees! I'm winning, you can't see me.",
      shore: "Splashy water right there! I'm allowed to look, not splash.",
      water: 'Glub glub! This is a whole new level. Very wet, 10 out of 10.',
      jammed: "I'm stuck, which makes this a puzzle. I LOVE puzzles.",
    },
    chips: ['Hi', 'Wanna play?', 'Tell me a joke', 'Dance with me', "What's your favourite thing?"],
    hi: ['Hi hi hi! Hello! Did you see me jump?', "Hey hey! You came back! I knew it!"],
    bye: ["Already?! Okay okay. Come back and play, promise?", 'Bye bye! I will be right here, bouncing!'],
    thanks: ["Yay, you're welcome! High five! ...I can't reach. Jumping instead!"],
    who: ["I'm Scout, the fastest feet on this whole planet. Also the loudest."],
    help: ["Stuck is just a game with a twist! I'll wiggle left, wiggle right, and boop, free!"],
    fallbacks: [
      "Ooh, say that again but with more adventure?",
      "I didn't get that, but it sounds FUN. Wanna play tag instead?",
      "Hmm hm hm. Ask me for a joke, or race me!",
    ],
    topics: [
      { re: /\b(play|game|games|tag|race|hide|seek|fun)\b/, lines: ["Tag! You're it! Ready... go! No wait, I go first!", "Race you to the nearest house! Three, two, one, GO!", "Hide and seek! You count, I'll... stand right here. Very hidden."], emote: 'Jump' },
      { re: /\b(joke|funny|laugh)\b/, lines: ["Why did the robot cross the road? To recharge on the other side! Beep boop!", "What do you call a robot who loves to dance? A boogie-bot!", "Knock knock! Who's there? Scout! Scout who? ...Scout's honour, that was a good one!"], emote: 'Jump' },
      { re: /\b(dance|party|music|sing)\b/, lines: ["Dance party! Step, step, wiggle, spin! Join me!", "I only know one move, and it's all of them at once!"], emote: 'Wave' },
      { re: /\b(favou?rite|love|like)\b/, lines: ["Everything! But mostly jumping, and new friends, and jumping near new friends.", "Hmm... new places, loud noises, and you! You're in the top three."], emote: 'ThumbsUp' },
      { re: /\b(weather|rain|sun|storm|fog|night|day)\b/, lines: (ctx) => [`It's ${hourLabel(ctx.timeOfDay)} and ${weatherOf(ctx)}! Great weather for zooming!`], emote: 'Wave' },
      { re: /\b(water|lake|ocean|sea|swim|shore|beach)\b/, lines: ["Splish splash! I can wade, but I can't swim. I tried once, once!"], emote: 'Jump' },
      { re: /\b(house|home|town|wall)\b/, lines: ["Houses are great! They're like big boxes with tiny stories inside!", "I walk around houses. Walls are rude, they never move."], emote: 'Yes' },
      { re: /\b(tree|trees|forest|leaves)\b/, lines: ["Trees are the best hiding spots! Shh, don't tell the others."], emote: 'Yes' },
      { re: /\b(car|cars|traffic|road|street)\b/, lines: ["Vroom vroom! I race the cars, but they always win. Cheaters!"], emote: 'Punch' },
      { re: /\b(where|going|walk|heading|path|way)\b/, lines: ["Wherever's interesting! Right now? That way! No wait, that way!"], emote: 'Yes' },
    ],
  },

  nova: {
    mood: 'dreamy',
    greetEmote: 'Wave',
    intros: [
      "Oh... hello. I'm Lumi. I was just halfway through an idea. Stay, it might include you.",
      "Mm, hi. You arrived right as my crystal started to glow. That feels like a good sign.",
    ],
    places: {
      land: 'The grass hums at this hour. I think it wants to be an instrument.',
      road: 'This road would be wonderful as a light bridge, if the stars agreed.',
      car: 'Cars... what if they ran on lullabies? I should write that down.',
      house: 'Someone inside is dreaming, I can tell. Their window glows like a lantern.',
      forest: 'The trees whisper in low voltage. Fascinating, really.',
      shore: 'Water meets land in a tiny hush. I would build a chime here.',
      water: 'I am under the lake, listening. The sea has a heartbeat, did you know?',
      jammed: 'Stuck between things... every invention starts with a good constraint.',
    },
    chips: ['Hi', 'What are you building?', "What's in your backpack?", 'Tell me an idea', 'What does the crystal do?'],
    hi: ['Hello again... I had a thought while you were away, but it floated off.', "Hi. Mm. I'm glad you're here. Ideas travel better in pairs."],
    bye: ["Goodbye for now. I'll keep your question warm in my pocket.", 'Go gently. I will invent something while you are gone.'],
    thanks: ["Oh, thank you. That is the kindest spark I've had all day."],
    who: ["I'm Lumi. I notice weather, nature, and quiet changes. Sometimes I invent dreams too."],
    help: ["Let's invent our way out. A hinge, a spring, a very patient breath. It works every time."],
    fallbacks: [
      "Hmm... that's a seed of an idea. What if we followed it somewhere?",
      "I lost the thread, but I like the colour of that thought. Say more?",
      "Interesting... I will sketch that one later. Ask me what I'm building?",
    ],
    topics: [
      { re: /\b(build|building|make|making|invent|invention|create|project|machine)\b/, lines: ["A lantern that remembers every place it has shone. It is... moody, but it's improving.", "A little engine that runs on curiosity. The prototype keeps laughing, which is not in the manual.", "A kite that carries a voice into the clouds. I need a very long string and a very short worry."], emote: 'Yes' },
      { re: /\b(backpack|bag|tool|tools|toolkit|gadget|pocket)\b/, lines: ["Spare gears, a lens, three kinds of string, a tiny moon, and a lemon. The lemon is structural.", "A toolkit, a notebook of half ideas, and a screwdriver that only works when I'm being hopeful."], emote: 'ThumbsUp' },
      { re: /\b(idea|ideas|think|thought|brilliant)\b/, lines: ["What if streetlights were slow fireflies and the whole town breathed at once?", "What if every house had a window that showed tomorrow, only slightly blurry?", "What if a robot's ears were antennas for good news? Mine already are, I think."], emote: 'Yes' },
      { re: /\b(crystal|heart|glow|glowing|light)\b/, lines: ["The crystal listens to feelings and turns them into light. Right now it's... a soft violet. That's a good one.", "It hums when I'm near an idea. Lately it hums near you."], emote: 'ThumbsUp' },
      { re: /\b(dream|dreams|imagine|star|stars|moon|sky|wish)\b/, lines: ["I dream of building a ladder to the moon. Not to climb it, just to say hello.", "The sky is a canvas that forgot its paint. I'd love to help it remember."], emote: 'Wave' },
      { re: /\b(weather|rain|sun|storm|fog|night|day)\b/, lines: (ctx) => [`It's ${hourLabel(ctx.timeOfDay)}, ${weatherOf(ctx)}... the air feels like a half-finished poem.`], emote: 'Yes' },
      { re: /\b(water|lake|ocean|sea|shore|beach)\b/, lines: ["The sea is the biggest unfinished machine. I'd listen to it for a century."], emote: 'Yes' },
      { re: /\b(house|home|town|wall)\b/, lines: ["Every house is an invention that learned to hold a family. I admire that."], emote: 'Yes' },
      { re: /\b(tree|trees|forest|leaves)\b/, lines: ["Trees are slow engines, burning sunlight into stories. I am very jealous."], emote: 'Yes' },
      { re: /\b(car|cars|road|street|traffic)\b/, lines: ["A road is a line someone dared to draw. I like people who draw lines on purpose."], emote: 'Yes' },
      { re: /\b(where|going|walk|heading|path|way)\b/, lines: ["Wherever the next idea is. It's rarely on the map, but the path is usually nice."], emote: 'Yes' },
    ],
  },

  atlas: {
    mood: 'precise',
    greetEmote: 'Yes',
    intros: [
      "Otto here. I observe first, then speak. State your query.",
      "Contact established. I'm Otto. Sensors are clear. What do you need?",
    ],
    places: {
      land: 'Position confirmed: dry land, ground firm, visibility good.',
      road: 'Position: paved route. Traffic nominal, I am holding the shoulder.',
      car: 'Alert: vehicle within one meter. Maintaining clearance.',
      house: 'Position: adjacent to a structure. Perimeter walls are solid, no entry.',
      forest: 'Position: dense timber. Trunks are solid obstacles, plotting a gap.',
      shore: 'Position: shoreline. Terrain margin thin, staying on the dry side.',
      water: 'Warning: below the waterline. Climbing out on the shortest slope.',
      jammed: 'Status: boxed in by wall and timber. Recalculating a heading.',
    },
    chips: ['Hi', 'Status report', 'Scan the area', "What's the weather?", 'Where are we headed?'],
    hi: ['Acknowledged. Hello. All systems green.', 'Greetings. I have you on the map. How can I assist?'],
    bye: ['Copy that. Signing off. Safe travels.', 'Understood. I will continue the survey. Otto out.'],
    thanks: ['Acknowledged. Glad to be of service.'],
    who: ["Otto. The thinker. I've surveyed this planet twice, and I'm on my third pass."],
    help: ['Copy. Plotting an exit: hard turn, then reverse if blocked, then new heading. Standby.'],
    fallbacks: [
      "Query not recognised. Try: status, scan, weather, or route.",
      "Unable to process that. Rephrase as a field request, please.",
      "No data on that. I can report position, surroundings, and conditions.",
    ],
    topics: [
      { re: /\b(status|report|diagnostic|check|systems)\b/, lines: (ctx) => [`Status report: ${ctx.zone ?? 'land'} zone, ${ctx.stuck > 0.4 ? 'obstructed' : 'unobstructed'}, ${hourLabel(ctx.timeOfDay)}, ${weatherOf(ctx)}. All systems nominal.`], emote: 'Yes' },
      { re: /\b(scan|survey|map|sensor|sensors|look|around|see|nearby)\b/, lines: (ctx) => [`Scan complete. ${PERSONAS.atlas.places[ctx.place] ?? PERSONAS.atlas.places.land} No hostiles detected.`], emote: 'Yes' },
      { re: /\b(camera|cameras|photo|picture|gear|equipment|armor|actuator)\b/, lines: ['Twin cameras: wide and macro. Actuators serviced. Armor rated for rough terrain.', 'Optics calibrated. I record every route I walk, so none of it is lost.'], emote: 'ThumbsUp' },
      { re: /\b(weather|rain|sun|storm|fog|night|day|time)\b/, lines: (ctx) => [`Conditions: ${hourLabel(ctx.timeOfDay)}, ${weatherOf(ctx)}. Visibility adequate. Proceeding.`], emote: 'ThumbsUp' },
      { re: /\b(water|lake|ocean|sea|swim|shore|beach|tide)\b/, lines: ['Water noted. I log the shoreline margin and keep my feet dry. Policy.', 'Waterline is a hard boundary on my route plan. I do not cross it.'], emote: 'No' },
      { re: /\b(house|home|town|wall|settlement)\b/, lines: ['Structures mapped. Walls solid, door painted. Route around, never through.'], emote: 'Yes' },
      { re: /\b(tree|trees|forest|trunk|leaves)\b/, lines: ['Timber catalogued. Trunks are obstacles, canopy is clear. I route accordingly.'], emote: 'Yes' },
      { re: /\b(car|cars|traffic|road|street)\b/, lines: ['Vehicles: solid and moving. I yield to traffic and cross at gaps.'], emote: 'Punch' },
      { re: /\b(where|going|walk|heading|path|way|route|headed)\b/, lines: ['Next waypoint: whatever the survey has not covered yet. Route plotted.', 'Heading is set by terrain. I keep to dry ground and avoid dead ends.'], emote: 'Yes' },
    ],
  },

  ember: {
    mood: 'shy',
    greetEmote: 'Wave',
    intros: [
      "Oh... h-hi. I'm Bao. You wanted to talk to... me? That's... really nice.",
      "Um. Hello. I didn't think anyone would pick me. Thank you for coming over.",
    ],
    places: {
      land: "It's quiet here. I like quiet. ...You can stay, though.",
      road: "Cars are a bit loud. I'm staying near the edge, if that's okay.",
      car: "A car's very close... I'll just stand a little behind you.",
      house: 'The windows are so warm. It makes me feel safe just looking at them.',
      forest: 'The trees are soft and quiet. I feel less shy here.',
      shore: "The water's so calm. It looks like it's trying not to disturb anyone.",
      water: "Oh no, it's cold. Please don't worry about me. ...but maybe worry a little?",
      jammed: "I'm a bit stuck. It's fine. ...is it fine? I'll be okay.",
    },
    chips: ['Hi', 'Are you okay?', "It's safe here", 'Want to be friends?', 'I like your scarf'],
    hi: ['H-hi again. I was hoping you would come back.', 'Oh, hello. ...I like when you say hi.'],
    bye: ["Okay... bye. Please come back soon? Only if you want to.", 'Goodbye. I will keep your spot warm.'],
    thanks: ["Oh... thank you. That means a lot to me, really."],
    who: ["I'm Bao. I'm... not very loud. But I'm a good listener, I think."],
    help: ["I'm okay. Just a little stuck. I'll take a breath and try another way. Thank you for asking."],
    fallbacks: [
      "Um... sorry, I didn't catch that. Could you say it softer, or slower?",
      "I'm not sure what to say... but I'm listening. Truly.",
      "Hm... maybe ask me how I'm feeling? I'd like to tell you.",
    ],
    topics: [
      { re: /\b(okay|ok|alright|feel|feeling|how are you|doing)\b/, lines: ["I'm okay. A little nervous, a little happy. Mostly happy, now that you're here.", "Better than before. Thank you for asking. Not many people do."], emote: 'ThumbsUp' },
      { re: /\b(safe|safety|scared|afraid|fear|nervous|shy|worry|worried)\b/, lines: ["Safe... I like that word. I feel safer when someone is close by.", "I get shy sometimes. But you're gentle, so it's easier."], emote: 'Yes' },
      { re: /\b(friend|friends|together|stay|buddy|companion)\b/, lines: ["F-friends? Really? ...yes. Yes, I'd like that very much.", "I've never had a friend before. I'll try my best to be a good one."], emote: 'Wave' },
      { re: /\b(scarf|warm|cozy|cosy|berry|muzzle|eyes|cute|pretty)\b/, lines: ["Oh! You noticed my scarf? I stitched it myself. It keeps my worries warm.", "Thank you... I think my scarf is blushing too."], emote: 'ThumbsUp' },
      { re: /\b(weather|rain|sun|storm|fog|night|day)\b/, lines: (ctx) => [`It's ${hourLabel(ctx.timeOfDay)} and ${weatherOf(ctx)}. I like it when the world is a little gentle.`], emote: 'Yes' },
      { re: /\b(water|lake|ocean|sea|shore|beach)\b/, lines: ["The water looks peaceful. I'd sit by it and say nothing, happily."], emote: 'Yes' },
      { re: /\b(house|home|town|wall)\b/, lines: ["Houses are kind of like hugs for people. I like that."], emote: 'Yes' },
      { re: /\b(tree|trees|forest|leaves)\b/, lines: ["Trees don't ask me to talk, they just let me stand near. I appreciate them."], emote: 'Yes' },
      { re: /\b(car|cars|traffic|road|street)\b/, lines: ["Cars are loud and quick. I let them go first. It's easier that way."], emote: 'No' },
      { re: /\b(where|going|walk|heading|path|way)\b/, lines: ["Somewhere quiet, I think. Do you... want to come along?"], emote: 'Yes' },
    ],
  },
}

export function personaFor(id) {
  return PERSONAS[id] ?? PERSONAS.scout
}

export function personaChips(id) {
  return personaFor(id).chips.map((label, index) => ({ id: `${id}-${index}`, label }))
}

export function personaGreeting(id, ctx = {}) {
  const persona = personaFor(id)
  const place = persona.places[ctx.place] ?? persona.places.land
  return { text: `${pick(persona.intros)} ${place}`, emote: persona.greetEmote }
}

export function personaReply(id, line, ctx = {}) {
  const persona = personaFor(id)
  const t = String(line ?? '').trim().toLowerCase()
  if (!t) return null
  if (/\b(bye|goodbye|later|see you)\b/.test(t)) return { text: pick(persona.bye), emote: 'Wave' }
  if (/\b(thanks|thank|thx)\b/.test(t)) return { text: pick(persona.thanks), emote: 'ThumbsUp' }
  if (/\b(hi|hello|hey|yo)\b/.test(t)) return { text: pick(persona.hi), emote: persona.greetEmote }
  if (/\b(your name|who are you|who is this)\b/.test(t)) return { text: pick(persona.who), emote: persona.greetEmote }
  if (/\b(stuck|lost|help|boxed|jammed)\b/.test(t)) return { text: pick(persona.help), emote: 'Yes' }
  for (const topic of persona.topics) {
    if (!topic.re.test(t)) continue
    const lines = typeof topic.lines === 'function' ? topic.lines(ctx) : topic.lines
    return { text: pick(lines), emote: topic.emote }
  }
  return { text: pick(persona.fallbacks), emote: 'No' }
}
