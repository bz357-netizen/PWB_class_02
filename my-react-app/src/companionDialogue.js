/**
 * Local dialogue library for Scout, Lumi, Otto and Bao (ids: scout, nova, atlas, ember).
 * English only. No network, no API key.
 *
 * Voices
 *   Scout (scout): playful companion — cheerful, curious, energetic.
 *   Lumi  (nova):  dreamer — gentle, imaginative, observant.
 *   Otto  (atlas): thinker — analytical, introverted, thoughtful.
 *   Bao   (ember): gentle soul — shy, warm, quietly funny.
 *
 * Everything is fictional character banter. Lines are written as short "beats" per character
 * (a beat is a role in a conversation: tired, love_work, human_report ...). An encounter is a
 * small script of beats, so the same topic sounds different depending on who speaks.
 *
 * The same functions feed both the speech bubbles over the planet and the chat panel, so a
 * given event reads identically in both places.
 */

export const NAMES = { scout: 'Scout', nova: 'Lumi', atlas: 'Otto', ember: 'Bao' }

const rand = (a, b) => a + Math.random() * (b - a)
const choose = (list) => list[Math.floor(Math.random() * list.length)]

/** Remembers recent lines so the same sentence is not repeated back to back. */
export function createMemory() {
  return { recent: [], topics: new Map() }
}

function fresh(list, memory) {
  if (!list?.length) return null
  const pool = memory ? list.filter((text) => !memory.recent.includes(text)) : list
  const text = choose(pool.length ? pool : list)
  if (memory) {
    memory.recent.push(text)
    if (memory.recent.length > 36) memory.recent.shift()
  }
  return text
}

/** Seconds a line stays up: enough to read, short enough not to clutter. */
export function readTime(text) {
  const length = String(text ?? '').length
  return Math.min(7, Math.max(2.8, 1.7 + length * 0.055))
}

// ---------------------------------------------------------------------------------------------
// Beats: one pool of lines per character. {peer} is replaced with the other speaker's name.
// ---------------------------------------------------------------------------------------------
const BEATS = {
  scout: {
    greet: ["Hey, you're here! Want to join my patrol?", 'Whoa, perfect timing! Got any news? I have three laps of news!', 'Hi, {peer}! I was just looking for someone to talk to!'],
    tired: ["Another shift? My battery is yawning, but there's so much left to explore!", "Work is exhausting. Want to pretend we took a wrong turn and see one more corner?"],
    tired_reply: ["Hang in there! Walk a little faster and the sleepies run away!", "Tired? Here's a joke to wake you up: why don't robots fear the dark? Built-in headlights!"],
    love_work: ['I love my job. Every day brings something new!', "Patrolling is like opening a mystery box every morning!"],
    love_reply: ["Wow, {peer} is amazing! I should try that too. Seriously. A little bit.", "Now I want to go do something useful. Just a little something!"],
    proud: ["I ran the whole route today and didn't miss a single corner!", "Mission accomplished! High five? ...Too far. I'll jump instead!"],
    human_report: ['That human keeps poking my head!', "Did you know a human stared at me for ages and poked me a bunch of times?", "That human is so sneaky. Every time I turn around, poke!"],
    human_reply: ["I'll pretend I didn't notice, then spin around fast and surprise them!", "I bet they just want to play. I want to poke back!"],
    weather_reply: ["Perfect weather for running around in circles!", "Right? That's exactly what I thought!"],
    scenery_open: ["Look over there! The water sparkles like someone spilled stars!", "Look, look! These trees grew a whole inch since yesterday!"],
    scenery_reply: ["Let's go check it out. There might be a secret!", "Whoa, you're right! I totally missed that!"],
    lost_open: ["Hey, I think I'm back where I started... Did the road move?", "Have I been on this path before? Or am I pretending I haven't?"],
    lost_reply: ["Being lost is just exploring in disguise!", "Don't panic. We follow the noisiest car, and it'll lead us somewhere!"],
    traffic_open: ["A car just zoomed past and nearly gave me a heart attack!", "So many cars on this road. One almost hugged me!"],
    traffic_reply: ["Next time I'll count to three before crossing. One, two, three, go! ...I mean, walk slowly.", "I love watching cars. They're faster than me, and I'm not okay with that!"],
    discovery_open: ["Big discovery: the walls of houses are square!", "I found an amazing echo today. I shouted at a house and it ignored me."],
    discovery_reply: ["Ha! That totally counts!", "Really? Take me there!"],
    joke_open: ["Okay, riddle: what's a robot's favorite dance? The Bolt-Boogie!", "I told a tree good morning yesterday and it said nothing. Cold shoulder!"],
    joke_reply: ["Ha ha ha! Another one, another one!", "Pfft! I'm saving that to tell everyone!"],
    disagree_open: ["I think the left path is more fun!", "No way. We should see the view first and work after!"],
    disagree_reply: ["Nope, the right path is definitely shorter!", "Hmph. Then I'll take the other one on purpose!"],
    disagree_resolve: ["Fine, fine. Your way this time, mine next time!", "Okay, no more arguing. Let's go together!"],
    encourage: ["You can do it! I'm cheering for you. Go go go!", "No problem, I'll be right behind you the whole way!"],
    thanks: ["Aw, thanks! You're awesome too!", "After a compliment like that, I could run ten more laps!"],
    farewell: ["Okay, I'm going to scout ahead. Talk later!", "Bye! Next time I'll have a brand-new story!"],
    group_chime: ["Me too! Count me in!", "What are you all talking about? Include me!"],
    morning_open: ["Good morning! Anyone up for a little adventure?", "Rise and shine! The planet is waiting for us!"],
    morning_reply: ["Really? Let's go check it out!", "Adventure accepted! Last one there is a rusty bolt!"],
    env_tease: ["Otto, you make everything sound like a science experiment.", "Leave it to Otto to turn a pretty view into data!"],
    otto_ask: ["Hey Otto, what are you thinking about?", "Otto! Brain break. What are you staring at?"],
    otto_tease: ["That's a very Otto answer.", "Classic Otto. Ten out of ten mysterious."],
    env_open: ["Do the trees look taller today, or is that just me being excited?", "Nature update! Everything looks ready for an adventure!"],
    env_theory: ["Maybe it rained? Or maybe the planet grew a little! Both are cool!", "Hypothesis: more sparkle equals more fun."],
    env_soft: ["Or the trees are just happy. I'm happy too!", "Good day for trees, good day for me!"],
    morning_spark: ["I saw sparkles too! Race you toward them!", "Lake sparkles count as treasure. Official Scout ruling!"],
    morning_slow: ["Slow is fine... for three seconds. Then we zoom!", "Okay, Bao pace for now. Then adventure pace!"],
    quiet_invite: ["Want to sit? I can sit! ...for a little bit!", "Quiet time? I can whisper my jokes."],
    quiet_yes: ["Quiet lake, loud heart. I can do that!", "Sitting accepted! Standing-still training!"],
    quiet_soft: ["I like quiet... briefly!", "Okay, fewer words. More looking!"],
    quiet_agree: ["Deal!", "Mm-hm!"],
    evening_open: ["Evening adventure briefing! Who saw something weird?", "Sunset patrol report: lots of pretty, zero boredom!"],
    evening_note: ["I counted six interesting corners before dusk!", "Discovery log: everything still amazing."],
    otto_reply: ["Thinking about the next adventure, obviously!", "I'm thinking... we should go that way!"],
    otto_thanks: ["You're welcome! I give great compliments!", "Anytime, mystery brain!"],
    funny_aside: ["Plot twist: I already packed snacks for the trees.", "Unexpected joke incoming... wait, that was it!"],
  },
  nova: {
    greet: ['Oh... hello. I was just wondering if clouds are the sky\'s scratch paper.', "Oh, it's you. I almost thought you were an idea in my head.", 'Hi, {peer}. Perfect timing. My crystal just glowed a little.'],
    tired: ["Work... mm. I was thinking about other things all day, so I'm not sure I did any.", "I'm so tired. My inspiration took the day off."],
    tired_reply: ["When you're tired, look at something far away. Maybe the inspiration is waiting there.", "Try drawing the tiredness as a cloud, then let it drift off."],
    love_work: ['I like assembling parts into things nobody has seen. That\'s my work and my playtime.', "While I work, little stars blink on inside my head."],
    love_reply: ["That sounds lovely... wait, what was I thinking about?", "You're right. Doing something well really is like building a tiny bridge."],
    proud: ["I finished a tiny invention. I forgot what it does, but it's beautiful!", "Done! Well... about half of half. Roughly."],
    human_report: ["A human kept staring at my crystal like they wanted to take it.", "A human poked me a few times. I thought a shooting star was knocking."],
    human_reply: ["Maybe they're just curious, like a kid looking at stars.", "Human fingers seem to glow... no wait, I'm seeing things."],
    weather_reply: ["This kind of weather is good for daydreaming and for ideas.", "Mm-hm, I was just thinking that. Actually no, I was thinking something else."],
    scenery_open: ["Look at that water. It's like the sky fell and broke into a mirror.", "The shadows of these trees fit together like a painting that isn't finished."],
    scenery_reply: ["I wish I could take it with me. I'd put it in a tiny jar.", "Yes! I saw it too. I think it winked at me."],
    lost_open: ["Am I... somewhere I don't know? I was counting clouds.", "Huh, this road wasn't here a minute ago."],
    lost_reply: ["Being lost is fine. Roads grow back on their own.", "Let's stop and look at the stars. Oh, it's daytime."],
    traffic_open: ["A car flew past me and the wind bent my ears sideways.", "The cars on the road look like a line of walking beetles."],
    traffic_reply: ["Maybe they're hurrying to see something wonderful too.", "I think they're lining up to visit the moon."],
    discovery_open: ["I discovered that shadows hide under your feet at noon.", "I think stones are stars that grow very slowly."],
    discovery_reply: ["That's even better than my discovery yesterday!", "Really? I should write that in my notebook... where's my notebook?"],
    joke_open: ["If clouds could talk, they'd only say: so soft, so soft.", "Here's a cold joke: my inspiration played hide and seek with me. It won."],
    joke_reply: ["Ha... I got it half a beat late, but it's good.", "Hee. You made me laugh and my crystal lit up."],
    disagree_open: ["I don't think we should rush. You only see things when you go slowly.", "Your idea is... fine. It's not as pretty as mine."],
    disagree_reply: ["Maybe. But my idea is a tiny bit more fun.", "Hmm... let me think. No wait, you might be right."],
    disagree_resolve: ["Then let's compromise and think while we walk.", "Okay, we each give a little. Let's go see together."],
    encourage: ["You can do it. I just hung a tiny star in my mind for you.", "Don't worry, inspiration always comes back. So will you."],
    thanks: ["Thank you... your words are like a little meteor.", "I'll remember that, if I don't forget."],
    farewell: ["I'm off. My ideas are waving at me from up ahead.", "Goodbye... wait, where was I going?"],
    group_chime: ["What are you talking about? I think I just had an idea, too.", "Mm, I'll join in. I wasn't doing anything important anyway."],
    morning_spark: ["I saw something sparkling near the lake yesterday.", "The morning light on the water looks like tiny ideas."],
    env_open: ["The trees look a little different today.", "The air feels softer. Did the forest change overnight?"],
    quiet_invite: ["Bao, do you want to sit by the lake for a while?", "Bao... want to find a quiet spot with me?"],
    quiet_soft: ["I like that we don't always have to talk.", "Quiet company is still company."],
    evening_open: ["The evening light makes every shadow look thoughtful.", "I keep noticing small changes in the hills."],
    morning_open: ["Good morning... the air feels like a new page.", "Morning light is soft. Perfect for noticing things."],
    morning_reply: ["Yes. Let's go gently and look closely.", "A sparkling lake sounds like a lovely beginning."],
    morning_slow: ["Slow is good. Rushing blurs the colors.", "We can wander at Bao's pace. I don't mind."],
    env_tease: ["Otto makes the world sound like a poem written in numbers.", "You and your patterns... I still like hearing them."],
    env_theory: ["Perhaps the moisture shifted. Or maybe the trees dreamed differently.", "I felt a change before I could name it."],
    env_soft: ["Maybe they are simply having a gentle day.", "I hope the trees feel seen."],
    otto_ask: ["Otto, what are you noticing right now?", "Otto... your quiet face looks full of thoughts."],
    otto_tease: ["That answer sounds exactly like you.", "Very Otto. Softly precise."],
    otto_reply: ["I was watching the light move across the water.", "Nothing urgent. Just the world rearranging itself."],
    otto_thanks: ["Thank you. That was kind.", "I'll keep that warmth."],
    evening_note: ["The hills changed hue after the clouds passed.", "Small details keep collecting in my mind."],
    funny_aside: ["If ideas were leaves, today would be autumn.", "I almost invented a cloud pillow. Almost."],
  },
  atlas: {
    greet: ["Hey, {peer}. Road treat you well?", "Hello. I just finished this stretch of patrol. Care to walk along?", "Morning. I already have today's repair list sorted."],
    tired: ["Another meeting? My battery just filed a complaint.", "Tired? A little. The work doesn't fix itself, though. Unfortunately."],
    tired_reply: ["Drink some water and save the hardest job for last.", "Five minutes of rest is fine. I'll keep an eye on the clock."],
    love_work: ["I actually like my job. Fixing things is satisfying.", "When a broken machine hums again, I think: worth it."],
    love_reply: ["Yes. That's my favorite moment.", "You get it! Nothing beats fixing something with your own hands."],
    proud: ["I fixed a streetlight earlier. Felt great when it lit up.", "Wrapped up today's work. Not a single screw left over."],
    human_report: ["That human moved my tools again. I suspect mischief.", "A human stared at my camera for a while and then tapped my casing.", "A human kept poking me, so I stopped and asked if they needed help. They ran."],
    human_reply: ["Probably curious. Don't make a big deal of it. A polite nod works.", "Maybe they just want to make friends."],
    weather_reply: ["Weather is weather. The work still needs doing, but a raincoat is smart.", "I've already adjusted today's route for it."],
    scenery_open: ["Look at that water. Reflects the sky like a freshly polished mirror.", "These trees are solid. Deep roots. I approve."],
    scenery_reply: ["Yes, a good view is the reward for good work.", "Worth a stop. I'll add it to my inspection log."],
    lost_open: ["This road isn't on my map. Hold on, let me recheck my bearings.", "I think I took a wrong turn. No big deal, I'll reroute."],
    lost_reply: ["Don't rush. Find higher ground and check the direction.", "Stopping beats wandering. Let's sketch a quick map."],
    traffic_open: ["Too many cars. I waited at that crossing a good while.", "A car passed within an arm's length of me. A bit too close."],
    traffic_reply: ["Look both ways. That's my basic rule.", "Slow and steady never fails."],
    discovery_open: ["Found a loose paving stone today and pressed it back in.", "Roofs have screws too. I tightened every one."],
    discovery_reply: ["It's the small details that show real craft.", "You noticed that? You're a careful one."],
    joke_open: ["I only know one joke: the screw fell out, and I laughed, because it meant more work.", "Know why robots are never late? Alarm clocks and a sense of duty."],
    joke_reply: ["Ha. I'll remember that one and tell the others.", "Not bad. Low bar for my laugh, but I actually laughed."],
    disagree_open: ["I'd stick to the main road. Shortcuts tend to cause trouble.", "Work first, play later. It's a matter of principle."],
    disagree_reply: ["Fair point, but my plan isn't baseless either.", "I disagree, but I'm willing to hear your reasons."],
    disagree_resolve: ["Alright, we meet in the middle: half the work, then play.", "Fine. You win this one."],
    encourage: ["You can do it. My first repair, my hands shook too.", "Take it slow. Finish today's task and that's a win."],
    thanks: ["Thanks. I'll remember the favor.", "That helps. I'm back to full power."],
    farewell: ["Alright, I'll get back to work. See you around.", "Jobs are waiting on me. Talk next time."],
    group_chime: ["Let me add one thing: three heads beat two.", "You talk, I'll listen. If a job comes up, I'm off."],
    env_theory: ["Possibly due to the recent rainfall. I noticed the soil moisture has increased.", "A pattern. Humidity rose, then the canopy answered."],
    otto_reply: ["Nothing in particular. Just observing the terrain.", "I am cataloguing irregularities. It is... peaceful."],
    otto_thanks: ["...Thank you, I think.", "Noted. I will file that under unexpected compliments."],
    evening_note: ["I logged three terrain anomalies before dusk.", "Interesting. The wind pattern shifted after midday."],
    morning_open: ["Morning. Conditions look suitable for a short survey.", "Good morning. I recommend a measured start."],
    morning_spark: ["Sparkle often indicates surface reflection after moisture.", "I noted similar glints near the shore yesterday."],
    morning_reply: ["A controlled inspection is acceptable.", "We can investigate. Slowly."],
    morning_slow: ["Agreed. Pace reduction improves observation quality.", "Bao's request is reasonable."],
    env_open: ["The canopy density appears altered.", "Subtle vegetation change detected."],
    env_tease: ["Humor noted. The method remains useful.", "Call it science if you want. It still explains the trees."],
    env_soft: ["Or they are having a statistically good day.", "Possible. Morale of trees is hard to quantify."],
    quiet_invite: ["If you require quiet, the lakeside is efficient.", "A low-stimulus area would help focus."],
    quiet_yes: ["Acceptable.", "Yes. Quiet supports clear thinking."],
    quiet_soft: ["Silence is data too.", "We do not need constant speech."],
    quiet_agree: ["Agreed.", "Correct."],
    evening_open: ["Evening summary: several minor terrain notes.", "Dusk is a good time to compare daytime readings."],
    funny_aside: ["Unexpected humor protocol: trees probably do not need snacks.", "I attempted a joke. Calibration pending."],
  },
  ember: {
    greet: ["Oh... hello. I didn't startle you, did I?", "Um... hi. The breeze is nice today.", "Oh... it's you, {peer}. I'm a little happy."],
    tired: ["Work again today... I'd love five more minutes of sleep.", "I'm so sleepy... could I lean on this tree for a moment?"],
    tired_reply: ["I know that feeling. Maybe we could walk slowly together?", "It's okay to say you're tired. I'll stay with you."],
    love_work: ["Actually... I don't mind work. When I make something warm again, I feel calm inside.", "When I get to help someone, I feel less tired."],
    love_reply: ["That's lovely. I'd like to be like that someday.", "I think you're amazing... I'll try my best."],
    proud: ["Today I... mended my scarf, and made a tiny one for the flower pot. I'm a little proud.", "I finished. It's small, but I think it looks nice."],
    human_report: ["A human kept staring at me earlier, and I got nervous...", "A human poked me a few times. My ears went red."],
    human_reply: ["Maybe they just want to be your friend.", "Don't be scared. They don't seem unkind, maybe just very curious."],
    weather_reply: ["Mm... weather like this makes my heart feel soft too.", "I like it too. It makes me want to slow down."],
    scenery_open: ["The water over there is so quiet. I'd like to sit beside it and say nothing.", "Look at the sky... that color is just like my scarf."],
    scenery_reply: ["Thank you for looking with me. I'd feel shy stopping alone.", "Mm, a view is nicer when someone shares it."],
    lost_open: ["Um... I think I'm lost. I'm sorry, am I slowing everyone down?", "I think I took a wrong turn... I'm not good with directions."],
    lost_reply: ["It's okay. We'll look together, nice and slow.", "Don't blame yourself. Roads move around. I get lost a lot too."],
    traffic_open: ["There are so many cars... I'm scared, so I only walk on the edge.", "A car honked just now and my heart is still racing."],
    traffic_reply: ["Staying on the side is fine. We're not in a hurry.", "Being careful isn't embarrassing at all."],
    discovery_open: ["I noticed the evening wind has a tiny bit of sweetness in it.", "I found a little flower by the road. I moved it out of the wind."],
    discovery_reply: ["You're so gentle, caring about even a flower.", "That's lovely. Next time I'd like to see it too."],
    joke_open: ["I thought of a tiny joke... why is the bear never late? It only walks slowly... sorry, not funny.", "Here's a joke: my scarf said it's warm, so I told it to go to work for me."],
    joke_reply: ["Heh... I laughed. Just a little.", "Hee. You tell it better than me. I'll remember it."],
    disagree_open: ["Um... maybe going slowly is better? Is that okay?", "I, I don't quite agree, but I'd like to hear your thoughts."],
    disagree_reply: ["Mm... let me think again. You make a good point.", "Sorry, I might be too stubborn."],
    disagree_resolve: ["Thank you for listening. Then let's go together.", "Okay, no more arguing. This feels better."],
    encourage: ["You're already doing so well. Really, I can see it.", "Don't be scared. I'm right here. Stop and rest if you need to."],
    thanks: ["Thank you... I feel a little warmer now.", "Mm, hearing that took half of my tiredness away today."],
    farewell: ["I'll head over there then... thank you for talking with me.", "Goodbye. I'd like to talk again next time."],
    group_chime: ["I... would like to listen too, if that's okay?", "You all sound like you're having fun. I'll just sit here and listen."],
    morning_slow: ["Can we go slowly? I haven't finished waking up.", "Adventure sounds nice... if we walk at nap speed."],
    env_soft: ["Maybe the trees are just having a good day.", "I think the forest looks happier. Or maybe I do."],
    quiet_yes: ["That sounds nice. It's quieter there.", "Yes. Lakes are good at keeping secrets."],
    quiet_agree: ["Me too.", "Mm. Same."],
    funny_aside: ["If the trees are happy, maybe they will share snacks.", "I almost said something clever... then I forgot it. Still funny somehow."],
    morning_open: ["Good morning... if we're going anywhere, can it be gentle?", "Morning. I woke up, mostly."],
    morning_spark: ["Sparkles are pretty... from a safe distance.", "I saw them too. Soft and shiny."],
    morning_reply: ["Okay... let's look. Slowly.", "I'll come. Please don't rush me."],
    env_open: ["The trees feel different... warmer, maybe?", "Something changed. I can't say what, but I feel it."],
    env_theory: ["Maybe rain? Or maybe they stretched a little.", "I don't know the science. It just looks kinder."],
    env_tease: ["Hee... Otto explains everything so carefully.", "Science Otto makes me feel safer somehow."],
    otto_ask: ["Otto... what are you thinking?", "Um, Otto? You look very focused."],
    otto_tease: ["That does sound like you.", "Hee. Very Otto."],
    otto_reply: ["I was thinking about quiet places.", "Nothing big. Just... noticing."],
    otto_thanks: ["Oh... thank you.", "That made me smile a little."],
    quiet_soft: ["I like that we don't always have to talk.", "Quiet with you feels easy."],
    evening_open: ["Evenings feel soft... like a scarf.", "The light is gentle tonight."],
    evening_note: ["I noticed the wind smelled a tiny bit sweet.", "I watched the shadows get longer and felt calm."],
  },
}

/** One line per weather for each voice. Used for event reactions and as a conversation opener. */
const WEATHER = {
  scout: {
    clear: ["The sun is huge! Great day for sprinting!", "The sky is so blue I want to run right to the edge of it!"],
    overcast: ["The clouds are so thick, like a giant blanket!", "Cloudy? No problem. I bring my own sunshine!"],
    fog: ["Whoa, so much fog! Let's play hide and seek!", "I can't see anything in this fog. So exciting!"],
    rain: [
      "Rain check on the adventure? Let's find a roof.",
      "It's raining! Can I jump in puddles on the way to shelter?",
      "Raindrops on my head, ding-ding-dong! Still, a roof would be smarter.",
    ],
    storm: ["Thunder! Exciting... and a tiny bit scary. Roof first!", "The wind is huge! It almost blew me away!"],
    snow: ["Snow! Soft and slow. Still counts as an adventure!", "Every flake is a tiny surprise. Watch me tip-toe!"],
  },
  nova: {
    clear: ["The sky is so clean today, like a freshly stretched canvas.", "Sunlight on my crystal, sparkling like it's trying to say something."],
    overcast: ["Low clouds, as if the sky is covering up my ideas.", "Cloudy days are good for inventing. Less light to distract me."],
    fog: ["Everything in the fog looks like a dream.", "The fog smudged the world into one soft brushstroke."],
    rain: [
      "The raindrops sound like tiny messages.",
      "The raindrops sound like a tiny song.",
      "Rain runs down my crystal like a little silver river.",
    ],
    storm: ["Thunder sounds like the sky turning a very big page.", "Lightning is the sky suddenly remembering something."],
    snow: ["Snow draws quiet patterns on the air.", "Each flake feels like a half-finished idea."],
  },
  atlas: {
    clear: ["Clear skies. Good conditions for outdoor work.", "Nice weather, dry roads. Patrol efficiency: excellent."],
    overcast: ["Overcast. Light is low, so work more carefully.", "Clouds are thick. Better check the tools once more."],
    fog: ["Heavy fog. Slow down and watch your footing.", "Low visibility. Extra caution at the crossings."],
    rain: [
      "Wet ground. Reduced traction. Excellent reason for a break.",
      "Rain. Slippery ground, so keep the tools covered.",
      "Rain is when things break. I should check the streetlights.",
    ],
    storm: ["Storm incoming. Find shelter first.", "Too much wind. High-up jobs are on hold."],
    snow: ["Snow cover. Pace down. Traction uncertain.", "Cold precipitation. Routes still open, just slower."],
  },
  ember: {
    clear: ["The sun is warm. It makes me want to stretch.", "Such nice weather... it makes me want to nap."],
    overcast: ["Cloudy... and a bit quiet inside, too.", "The clouds put the light away, and somehow I feel lighter."],
    fog: ["It's so quiet in the fog. I like it, and I'm a tiny bit scared.", "The fog makes everything soft, like a big blanket."],
    rain: [
      "Could we wait somewhere cozy?",
      "The sound of rain is making me sleepier...",
      "Rain pattering on my scarf is so comforting.",
    ],
    storm: ["That thunder... I, I'm a little scared.", "The wind is so strong... I want to find somewhere to hide."],
    snow: ["Snow is soft... let's walk carefully.", "Cold flakes on my scarf. I still like them."],
  },
}

/** Time-of-day asides. Stars only appear when night and the sky is clear enough. */
const PHASE = {
  scout: {
    morning: ["Morning! What's our first adventure?", "Sunrise stretch complete. Ready to sprint!"],
    evening: ["Evening already? One more loop!", "The light is getting soft, but I'm not done yet."],
    night: ["One last little patrol, then recharge time.", "Night shadows are long. I'll stomp a few, then rest."],
    night_stars: ["The stars came out! Worth one tiny victory lap.", "Starlight patrol! Then I'll recharge. Promise."],
  },
  nova: {
    morning: ["The morning light gave me an idea.", "Morning feels like a blank page again."],
    evening: ["Evening colors are rearranging themselves.", "The sky is mixing paints. I want to watch."],
    night: ["I wonder what robots dream about.", "Night makes my thoughts quieter and stranger."],
    night_stars: ["The stars seem to be saying hello to each other.", "Tonight the stars look like unfinished notes."],
  },
  atlas: {
    morning: ["Systems ready. Let's get moving.", "Morning checklist complete. All clear."],
    evening: ["Evening. Wrap the outdoor tasks.", "Light is falling. Finish clean, then settle."],
    night: ["Night shift complete. Entering rest mode.", "Quiet hours. Reduced activity recommended."],
    night_stars: ["Clear night. Visibility excellent for rest.", "Stars confirmed. No more outdoor work tonight."],
  },
  ember: {
    morning: ["Good morning. Shall we take a quiet walk?", "Morning... soft and slow. That suits me."],
    evening: ["Evenings feel cozy. I like this pace.", "The day is folding up. I'm folding with it."],
    night: ["Good night. I'll be right here.", "Night is for quiet. I'll rest nearby."],
    night_stars: ["The stars are gentle tonight.", "So many quiet lights... good night."],
  },
}

const SHELTER = {
  scout: {
    seeking: ["Roof quest activated! Follow me!", "Adventure pause: finding cover!"],
    arrived: ["Shelter secured! Still fun under here.", "Made it! Rain can keep dancing outside."],
    exposed: ["No roof nearby. Standing tough in the open for now.", "Can't find cover. I'll wait it out honestly."],
    sharing: ["Crowded porch party! Hi, {peer}!", "Room for one more under this roof?"],
  },
  nova: {
    seeking: ["Looking for a quiet overhang...", "The rain is writing. I need a dry page."],
    arrived: ["Dry enough to keep listening to the rain.", "Under here, the droplets become a softer song."],
    exposed: ["No shelter in reach. I'll stay put and listen.", "Nowhere dry nearby. I'll wait without pretending."],
    sharing: ["Oh, {peer}. The rain sounds nicer with company.", "We can share this little dry corner."],
  },
  atlas: {
    seeking: ["Locating nearest covered doorstep.", "Shelter first. Conversation second."],
    arrived: ["Under cover. Status: damp but functional.", "Shelter reached. Monitoring the weather from here."],
    exposed: ["No reachable shelter. Holding position. Not sheltered.", "Cover unavailable. Remaining outdoors by necessity."],
    sharing: ["{peer} also chose this doorstep. Efficient.", "Shared shelter. Keep the entrance clear."],
  },
  ember: {
    seeking: ["Looking for somewhere cozy...", "I hope there's a dry spot nearby."],
    arrived: ["Ah... this is better. Warm enough to wait.", "Cozy corner found. I'll stay right here."],
    exposed: ["I can't find a roof... I'll wait carefully out here.", "No shelter close by. I'll be honest and stay put."],
    sharing: ["{peer}... we can wait together, right?", "I'm glad you're here under this little roof."],
  },
}

const WIND = {
  scout: ["Whoa, wind boost! Still upright!", "The wind wants a race. Not today!"],
  nova: ["The wind keeps rearranging my thoughts.", "Gusts feel like invisible brushstrokes."],
  atlas: ["Strong wind. Reduce pace. Secure tools.", "Crosswind noted. Shorten the outdoor route."],
  ember: ["The wind is pushy... I'll walk smaller steps.", "Hold onto your scarves. Mine is fluttering."],
}

const PREVIEW = {
  scout: ["This is a weather preview, right? Still counts as practice!", "Preview mode! Fake rain, real splash energy."],
  nova: ["A preview sky... like trying on a dream before wearing it.", "Preview weather. My ideas can still wander through it."],
  atlas: ["Manual preview engaged. Treating conditions as simulated.", "Preview weather only. Logging responses for testing."],
  ember: ["This is just a preview... still makes me want somewhere cozy.", "Preview weather. I'll react gently, just in case."],
}

const UNCERTAIN = {
  scout: ["Sky data is fuzzy. I'll keep exploring carefully!", "No confirmed live weather yet. Adventure continues softly."],
  nova: ["The live sky is quiet on the wire. I'll wait before naming it.", "Weather signal feels unfinished. I'll speak softly about it."],
  atlas: ["Live weather unavailable. No confirmed conditions to report.", "Stale weather sample. Holding judgment on Manhattan conditions."],
  ember: ["I don't know the live weather for sure... I'll stay gentle.", "The sky report didn't arrive. I won't guess."],
}

/** Short thoughts (say) and inner thoughts (think) that fit what a companion is sensing. */
const SELF = {
  scout: {
    say: {
      idle: ["Hmm, which way should I run today?", "Thump, thump, thump. I love the sound of my own footsteps!", "Am I running faster than yesterday? Maybe a little?"],
      night: ["One last little patrol, then recharge time.", "Night shadows are long. I'll stomp a few, then rest."],
      shore: ["The sand by the water is so soft. I want to stomp it!", "No swimming, no swimming... just a peek."],
      water: ["Whoa, cold toes! This is wading adventure!", "Splish splash! I'm a water detective!"],
      house: ["Knock knock! Nobody home. I checked already!", "This door is a great color. I want to touch it."],
      car: ["A car! Let's see who's faster!", "Beep beep! Make way, the detective is crossing!"],
      lost: ["Huh, I'm back here again? The road must be playing hide and seek.", "Getting lost is exploring, right? Right?"],
      tired: ["Haaa... too much running. Time to rest my feet!", "Five more minutes of sleep. Just five..."],
      proud: ["I finished the whole route. What a little genius!", "Another small problem solved. Gold star for me!"],
      human: ["That human kept poking my head!", "That human is so mischievous. I turn, they poke. Hehe."],
      discovery: ["I found a secret corner! Not telling anyone yet!", "Come look! This rock looks like a loaf of bread!"],
    },
    think: {
      idle: ["Something new is definitely going to happen today.", "I really want to know what's at the top of that tree."],
      night: ["One more tiny lap, then recharge.", "Dark doesn't scare me. Rest can wait a minute."],
      shore: ["If I could swim, I'd already be in there."],
      water: ["Are there little fish peeking at me?"],
      house: ["I wonder if there are snacks inside."],
      car: ["If only I had wheels. Zoom!"],
      lost: ["Don't panic, don't panic. I'm an explorer!"],
      tired: ["Just a little longer, then I can rest."],
      proud: ["Am I the best? Yes. Obviously."],
      human: ["That human. Next time I'm teasing them back."],
      discovery: ["Today's discovery needs to be written down."],
    },
  },
  nova: {
    say: {
      idle: ["Oh, what was I thinking about...", "Mm... the cloud today looks a bit like a whale.", "I think I drifted off again."],
      night: ["I wonder what robots dream about.", "Night makes my thoughts quieter and stranger."],
      shore: ["The light on the water blinks like a poem that isn't finished.", "I'd love to pocket these ripples."],
      water: ["The water at my feet is cold. Like stepping on a cloud.", "Does this water flow up to the sky?"],
      house: ["There's a story sleeping behind that window.", "The shape of that roof is funny. It looks like a hat."],
      car: ["The cars are so fast, like little comets.", "Where are they all rushing off to?"],
      lost: ["Huh, where am I? Let me stop and think.", "The road seems to have turned a corner by itself."],
      tired: ["My inspiration is a bit tired today.", "Let me zone out for a bit and recharge."],
      proud: ["I made another strange little invention and I love it.", "Done. Although I forgot what it's for."],
      human: ["A human kept poking me. Do they want to hear a story?", "That human seems to be holding a little scrap of starlight."],
      discovery: ["I found out shadows hide at noon.", "This stone feels like the back of the moon."],
    },
    think: {
      idle: ["If the wind had a color, what color would it be...", "That idea... where did it run off to?", "Maybe I could build a bridge out of clouds."],
      night: ["Night feels like a soft unfinished poem."],
      shore: ["Maybe another me lives in the water."],
      water: ["If I sank to the bottom, could I hear the sky?"],
      house: ["It must be so warm in there when the lights are on."],
      car: ["I wish cars could float."],
      lost: ["Maybe getting lost is how you find new roads."],
      tired: ["I'll close my eyes a moment and let the inspiration catch up."],
      proud: ["This invention deserves a name."],
      human: ["Do their fingers want a crystal too?"],
      discovery: ["I'll put today's discovery in my star notebook."],
    },
  },
  atlas: {
    say: {
      idle: ["Patrol first, notes second.", "One task at a time.", "Steady feet, steady mind."],
      night: ["Night patrol. Bring a light.", "Streetlights are on. That's good news."],
      shore: ["Loose ground by the water. Walk carefully.", "Noting this. Shoreline likely collapses in high water."],
      water: ["Shallow enough to wade, but keep the screws dry.", "Wading. Mind the joints."],
      house: ["Neatly built wall. Nice craftsmanship.", "That eave is crooked. I'll come fix it sometime."],
      car: ["Crossing. Look left, then right.", "That car drives steadily. Worth a nod."],
      lost: ["Slightly off course. Recalibrating.", "No rush. Locate first, then move."],
      tired: ["A little tired, but the work is nearly done.", "Five-minute break, then back to it."],
      proud: ["Fixed that one, and it's spinning. Very satisfying.", "Clean finish today. Nice."],
      human: ["A human poked me a few times. Do they need help?", "That human knocks on my casing with real rhythm."],
      discovery: ["Found a loose paving stone. Pressed it back in.", "The roots on this tree are rock solid."],
    },
    think: {
      idle: ["Did I miss anything on today's task list?", "What needs fixing next?"],
      night: ["Quiet night. Good for maintenance."],
      shore: ["Note: the east shoreline needs reinforcing."],
      water: ["I'll check the road under the water another day."],
      house: ["That door hinge squeaks. I brought my oil can."],
      car: ["A signal at this crossing would help."],
      lost: ["Locate first. No panic. I'll find the way back."],
      tired: ["Just a short rest. Doesn't count as slacking."],
      proud: ["Every repair finished makes things feel more solid."],
      human: ["Did I do something wrong, or are they just saying hi?"],
      discovery: ["That detail goes in the inspection log."],
    },
  },
  ember: {
    say: {
      idle: ["The breeze is... really nice today.", "Mm... walking slowly. No rush.", "Um... am I walking too slowly?"],
      night: ["The night is so quiet. I kind of like it.", "So many stars. I'm getting a bit sleepy, though."],
      shore: ["The sound of the water makes my heart feel soft.", "I'd love to sit here and say nothing."],
      water: ["The water's cold... I'll be careful.", "When my feet go in, my heartbeat slows down."],
      house: ["That house looks so warm. Is someone inside waiting for someone to come home?", "The light in that window looks like a tiny hug."],
      car: ["So many cars... I'll stay on the edge.", "That horn just now startled me."],
      lost: ["I think I'm lost... it's okay, I'll look slowly.", "Sorry, I took a tiny wrong turn."],
      tired: ["Work again today... I'd love five more minutes of sleep.", "I'm so sleepy... let me lean here for a bit."],
      proud: ["I mended my scarf today. I'm a little happy.", "Finishing one small thing makes me feel warm inside."],
      human: ["A human kept staring at me, and I got nervous...", "Someone poked me a few times and my ears went red."],
      discovery: ["A new little flower opened by the road.", "I noticed the evening wind smells a bit sweet."],
    },
    think: {
      idle: ["I hope not many people talk to me today... but a few would be okay.", "I want to remember this moment properly."],
      night: ["The night doesn't judge me. That's nice."],
      shore: ["If I could, I'd take a little nap here."],
      water: ["The water feels like it's comforting me."],
      house: ["Someday I'd like a tiny home of my own."],
      car: ["Stay calm, stay calm. Just stay on the edge."],
      lost: ["It's okay, it's okay. I'll find the way."],
      tired: ["I'd love five more minutes of sleep... just five."],
      proud: ["It's small, but I did it."],
      human: ["Maybe they just wanted to be my friend. Right?"],
      discovery: ["I'll remember where this flower is and visit tomorrow."],
    },
  },
}

/** How often each voice reaches for each kind of line when nothing special is happening. */
export const SELF_BASELINE = {
  scout: { idle: 3, discovery: 1.5, proud: 0.6 },
  nova: { idle: 3.5, discovery: 1.2, proud: 0.5 },
  atlas: { idle: 2.5, proud: 1.6, discovery: 1.4 },
  ember: { idle: 2.5, tired: 2.2, discovery: 0.8 },
}

const GESTURE = {
  greet: 'Wave',
  tired_reply: 'Yes',
  love_work: 'ThumbsUp',
  love_reply: 'Yes',
  proud: 'ThumbsUp',
  human_report: 'Jump',
  human_reply: 'Yes',
  weather_reply: 'Yes',
  scenery_reply: 'Yes',
  lost_reply: 'Yes',
  traffic_open: 'No',
  traffic_reply: 'Yes',
  discovery_open: 'Yes',
  joke_open: 'Jump',
  joke_reply: 'Yes',
  disagree_open: 'No',
  disagree_reply: 'No',
  disagree_resolve: 'Yes',
  encourage: 'ThumbsUp',
  thanks: 'Yes',
  farewell: 'Wave',
  group_chime: 'Wave',
}

/** Chance a given voice actually gestures on a line. */
const GESTURE_CHANCE = { scout: 0.8, nova: 0.5, atlas: 0.55, ember: 0.35 }

const EXPRESS = {
  tired: { Sad: 0.5 },
  human_report: { Surprised: 0.6 },
  lost_open: { Sad: 0.3, Surprised: 0.2 },
  traffic_open: { Surprised: 0.55 },
  disagree_open: { Angry: 0.35 },
  disagree_reply: { Angry: 0.25 },
  proud: { Surprised: 0.2 },
}

function gestureFor(id, beat) {
  const base = GESTURE[beat]
  if (!base) return null
  if (Math.random() > (GESTURE_CHANCE[id] ?? 0.5)) return null
  if (id === 'ember' && (base === 'Jump' || base === 'Punch')) return 'Wave'
  if (id === 'atlas' && base === 'Jump') return 'Yes'
  return base
}

export function weatherLine(id, weather, memory) {
  const pool = WEATHER[id]?.[weather] ?? WEATHER[id]?.clear
  return fresh(pool, memory)
}

function beatLine(id, beat, ctx, memory) {
  if (beat === 'weather_open') return weatherLine(id, ctx?.weather ?? 'clear', memory)
  return fresh(BEATS[id]?.[beat], memory)
}

// ---------------------------------------------------------------------------------------------
// Encounters
// ---------------------------------------------------------------------------------------------
const PAIR_TOPICS = [
  { id: 'workload', openers: { ember: 3, scout: 1.4, nova: 1.4, atlas: 0.5 }, seq: ['A:tired', 'B:love_work', 'A:love_reply', 'B:encourage'], tail: 'A:thanks' },
  { id: 'cheer', openers: { ember: 2.5, nova: 1.5, scout: 1, atlas: 0.6 }, seq: ['A:tired', 'B:encourage', 'A:thanks', 'B:farewell'] },
  { id: 'pride', openers: { atlas: 3, ember: 1.3, nova: 1.3, scout: 1.5 }, seq: ['A:proud', 'B:love_reply', 'A:thanks'] },
  { id: 'human', openers: { scout: 3, ember: 2, nova: 1.5, atlas: 1 }, seq: ['A:human_report', 'B:human_reply', 'A:thanks'] },
  { id: 'weather', openers: { nova: 2, ember: 1.5, scout: 1.4, atlas: 1.4 }, seq: ['A:weather_open', 'B:weather_reply', 'A:farewell'] },
  { id: 'scenery', openers: { nova: 2.5, ember: 2, scout: 1.5, atlas: 1 }, seq: ['A:scenery_open', 'B:scenery_reply', 'A:farewell'] },
  { id: 'lost', openers: { ember: 2.5, nova: 2, scout: 1.4, atlas: 0.5 }, seq: ['A:lost_open', 'B:lost_reply', 'A:thanks', 'B:farewell'] },
  { id: 'traffic', openers: { ember: 2.2, scout: 2, nova: 1.4, atlas: 1.2 }, seq: ['A:traffic_open', 'B:traffic_reply', 'A:thanks'] },
  { id: 'discovery', openers: { scout: 2, atlas: 2, ember: 1.6, nova: 1.6 }, seq: ['A:discovery_open', 'B:discovery_reply', 'A:joke_open', 'B:joke_reply'] },
  { id: 'joke', openers: { scout: 3, atlas: 1.2, nova: 1.5, ember: 0.8 }, seq: ['A:joke_open', 'B:joke_reply', 'B:joke_open', 'A:joke_reply'] },
  { id: 'disagree', openers: { scout: 2.5, nova: 1.8, atlas: 2.2, ember: 0.6 }, seq: ['A:disagree_open', 'B:disagree_reply', 'A:disagree_resolve', 'B:thanks'] },
  // Society scripts (Scout / Lumi / Otto / Bao).
  { id: 'env_talk', openers: { nova: 3.2, atlas: 2.4, scout: 1.2, ember: 1.4 }, seq: ['A:env_open', 'B:env_theory', 'A:env_tease', 'B:env_soft'] },
  { id: 'scout_otto', openers: { scout: 3.4, atlas: 1.1, nova: 0.4, ember: 0.3 }, seq: ['A:otto_ask', 'B:otto_reply', 'A:otto_tease', 'B:otto_thanks'] },
  { id: 'quiet_friends', openers: { nova: 3.5, ember: 3.2, scout: 0.2, atlas: 0.2 }, seq: ['A:quiet_invite', 'B:quiet_yes', 'A:quiet_soft', 'B:quiet_agree'] },
  { id: 'bao_aside', openers: { ember: 2.8, nova: 1.6, scout: 1.2, atlas: 0.8 }, seq: ['A:funny_aside', 'B:joke_reply', 'A:thanks'] },
]

const GROUP_TOPICS = [
  { id: 'g_human', openers: { scout: 3, ember: 2, nova: 1.5, atlas: 1 }, seq: ['A:human_report', 'B:human_reply', 'C:group_chime', 'A:thanks'] },
  { id: 'g_weather', openers: { nova: 2, ember: 1.5, scout: 1.4, atlas: 1.4 }, seq: ['A:weather_open', 'B:weather_reply', 'C:weather_reply', 'A:farewell'] },
  { id: 'g_scenery', openers: { nova: 2.5, ember: 2, scout: 1.5, atlas: 1 }, seq: ['A:scenery_open', 'B:scenery_reply', 'C:group_chime', 'C:scenery_reply'] },
  { id: 'g_joke', openers: { scout: 3, atlas: 1.2, nova: 1.5, ember: 0.8 }, seq: ['A:joke_open', 'B:joke_reply', 'C:joke_open', 'A:joke_reply'] },
  { id: 'g_work', openers: { ember: 3, scout: 1.2, nova: 1.4, atlas: 0.5 }, seq: ['A:tired', 'B:love_work', 'C:encourage', 'A:thanks'] },
  { id: 'g_lost', openers: { ember: 2.5, nova: 2, scout: 1.4, atlas: 0.5 }, seq: ['A:lost_open', 'B:lost_reply', 'C:lost_reply', 'A:thanks'] },
  { id: 'morning_walk', openers: { scout: 3.6, nova: 2.2, ember: 1.8, atlas: 0.2 }, seq: ['A:morning_open', 'B:morning_spark', 'A:morning_reply', 'C:morning_slow'] },
  { id: 'evening_talk', openers: { nova: 2.8, atlas: 2.6, scout: 2, ember: 0.3 }, seq: ['A:evening_open', 'B:evening_note', 'C:env_tease', 'B:env_theory'] },
  { id: 'g_env', openers: { nova: 3, atlas: 2.5, scout: 1.6, ember: 1.5 }, seq: ['A:env_open', 'B:env_theory', 'C:env_tease', 'D:env_soft'] },
]

function weighted(items, weightOf) {
  let total = 0
  const weights = items.map((item) => {
    const w = Math.max(0, weightOf(item))
    total += w
    return w
  })
  if (total <= 0) return choose(items)
  let roll = Math.random() * total
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i]
    if (roll <= 0) return items[i]
  }
  return items[items.length - 1]
}

const TOPIC_NEEDS = {
  human: (ctx, ids) => (ids.some((id) => ctx.poked?.[id]) ? 7 : 0.25),
  g_human: (ctx, ids) => (ids.some((id) => ctx.poked?.[id]) ? 7 : 0.25),
  lost: (ctx, ids) => (ids.some((id) => ctx.lost?.[id]) ? 6 : 0.6),
  g_lost: (ctx, ids) => (ids.some((id) => ctx.lost?.[id]) ? 6 : 0.5),
  traffic: (ctx, ids) => (ids.some((id) => ctx.nearCar?.[id]) ? 5 : 0.5),
  weather: (ctx) => (ctx.weather && ctx.weather !== 'clear' ? 3 : 1),
  g_weather: (ctx) => (ctx.weather && ctx.weather !== 'clear' ? 3 : 1),
  // Life and working-status chats are the default “how’s it going” when two robots meet.
  workload: () => 3.2,
  cheer: () => 2.4,
  pride: () => 2.6,
  g_work: () => 2.8,
  env_talk: () => 3.4,
  scout_otto: () => 2.6,
  quiet_friends: () => 3.1,
  bao_aside: () => 2.2,
  morning_walk: () => 3.5,
  evening_talk: () => 3.3,
  g_env: () => 3.2,
}

/**
 * Builds a short script for two or three companions.
 * Returns `{ topic, lines: [{ who, text, beat, gesture, express }] }`.
 */
export function buildEncounter(memberIds, ctx, memory, forceTopic) {
  const ids = memberIds.slice()
  const key = ids.slice().sort().join('+')
  const pool = ids.length >= 3 ? GROUP_TOPICS : PAIR_TOPICS
  const topic =
    pool.find((item) => item.id === forceTopic) ??
    weighted(pool, (item) => {
      const need = TOPIC_NEEDS[item.id]?.(ctx ?? {}, ids) ?? 1
      const opener = Math.max(...ids.map((id) => item.openers[id] ?? 1))
      const repeat = memory?.topics.get(key) === item.id ? 0.15 : 1
      return need * opener * repeat
    })
  memory?.topics.set(key, topic.id)

  // Prefer natural openers for society scripts; otherwise weight by opener scores.
  let first = weighted(ids, (id) => topic.openers[id] ?? 1)
  if (topic.id === 'scout_otto' && ids.includes('scout') && ids.includes('atlas')) first = 'scout'
  if (topic.id === 'quiet_friends' && ids.includes('nova')) first = 'nova'
  if (topic.id === 'morning_walk' && ids.includes('scout')) first = 'scout'
  if ((topic.id === 'env_talk' || topic.id === 'g_env') && ids.includes('nova')) first = 'nova'
  const rest = ids.filter((id) => id !== first)
  // Stable partner order for scripted multi-role beats (B/C/D).
  if (topic.id === 'env_talk' || topic.id === 'g_env') {
    rest.sort((a, b) => {
      const rank = { atlas: 0, scout: 1, ember: 2, nova: 3 }
      return (rank[a] ?? 9) - (rank[b] ?? 9)
    })
  } else if (topic.id === 'morning_walk') {
    rest.sort((a, b) => {
      const rank = { nova: 0, ember: 1, atlas: 2, scout: 3 }
      return (rank[a] ?? 9) - (rank[b] ?? 9)
    })
  } else if (topic.id === 'evening_talk') {
    rest.sort((a, b) => {
      const rank = { atlas: 0, scout: 1, nova: 2, ember: 3 }
      return (rank[a] ?? 9) - (rank[b] ?? 9)
    })
  } else rest.sort(() => Math.random() - 0.5)
  const roles = { A: first, B: rest[0], C: rest[1] ?? rest[0], D: rest[2] ?? rest[1] ?? rest[0] }

  const seq = topic.seq.slice()
  if (topic.tail && Math.random() < 0.5) seq.push(topic.tail)
  const scripted = ['morning_walk', 'evening_talk', 'quiet_friends', 'scout_otto', 'env_talk', 'g_env'].includes(topic.id)
  if (!scripted && Math.random() < 0.55) seq.unshift('A:greet')

  const lines = []
  let previous = null
  for (const token of seq) {
    const [role, beat] = token.split(':')
    const who = roles[role]
    if (!who || !ids.includes(who)) continue
    let text = beatLine(who, beat, ctx, memory)
    if (!text) continue
    const peerId = previous && previous !== who ? previous : ids.find((id) => id !== who)
    text = text.replace('{peer}', NAMES[peerId] ?? '')
    lines.push({ who, text, beat, gesture: gestureFor(who, beat), express: EXPRESS[beat] ?? null })
    previous = who
  }
  return { topic: topic.id, lines }
}

// ---------------------------------------------------------------------------------------------
// Self-talk and thoughts
// ---------------------------------------------------------------------------------------------
/**
 * `tags` is a map of { tag: weight }. Returns `{ text, kind, tag }` or null.
 * Thoughts are slightly more common than spoken asides, so the scene stays quiet.
 */
export function pickSelfTalk(id, tags, memory, preferKind) {
  const kind = preferKind ?? (Math.random() < (id === 'scout' ? 0.6 : 0.45) ? 'say' : 'think')
  const sets = SELF[id]
  const entries = Object.entries(tags).filter(([tag, weight]) => weight > 0 && (sets?.[kind]?.[tag] || (kind === 'say' && tag.startsWith('weather:'))))
  if (!entries.length) return null
  const [tag] = weighted(entries, ([, weight]) => weight)
  let text
  if (tag.startsWith('weather:')) text = weatherLine(id, tag.slice(8), memory)
  else text = fresh(sets[kind][tag], memory)
  return text ? { text, kind, tag } : null
}

/** Weather-event reaction. `reply` is a calmer follow-up from another companion. */
export function weatherReaction(id, weather, memory) {
  return weatherLine(id, weather, memory)
}

export function weatherReply(id, memory) {
  return fresh(BEATS[id]?.weather_reply, memory)
}

/** Stars only when night and the sky is clear enough to see them. */
export function canSeeStars(ctx = {}) {
  if ((ctx.phase ?? phaseOf(ctx.timeOfDay)) !== 'night') return false
  const weather = ctx.weather ?? 'clear'
  return weather === 'clear'
}

function phaseOf(hour) {
  const h = ((Number(hour) % 24) + 24) % 24
  if (h >= 5 && h < 8) return 'morning'
  if (h >= 8 && h < 17) return 'day'
  if (h >= 17 && h < 20) return 'evening'
  return 'night'
}

export function phaseLine(id, ctx, memory) {
  const phase = ctx.phase ?? phaseOf(ctx.timeOfDay)
  if (phase === 'night' && canSeeStars(ctx)) return fresh(PHASE[id]?.night_stars, memory)
  return fresh(PHASE[id]?.[phase], memory)
}

export function shelterLine(id, kind, memory) {
  return fresh(SHELTER[id]?.[kind], memory)
}

export function windLine(id, memory) {
  return fresh(WIND[id], memory)
}

/**
 * Environment-aware reaction. Honours preview / uncertain live state so robots
 * never invent confirmed Manhattan weather.
 */
export function envReaction(id, ctx, kind, memory) {
  if (ctx?.uncertain) return fresh(UNCERTAIN[id], memory)
  if (kind === 'preview' || (ctx?.isPreview && kind === 'weather')) {
    const preview = fresh(PREVIEW[id], memory)
    if (kind === 'preview') return preview
  }
  if (kind === 'weather') return weatherLine(id, ctx?.weather ?? 'clear', memory)
  if (kind === 'phase') return phaseLine(id, ctx, memory)
  if (kind === 'wind') return windLine(id, memory)
  if (kind === 'seeking' || kind === 'arrived' || kind === 'exposed' || kind === 'sharing') {
    return shelterLine(id, kind, memory)
  }
  if (kind === 'snow') return weatherLine(id, 'snow', memory)
  return null
}

// ---------------------------------------------------------------------------------------------
// Talking to the player
// ---------------------------------------------------------------------------------------------
const INTROS = {
  scout: ["Hehe, you found me! I'm Scout, the playful companion! Want to play?", "Oh, you came! I was just looking for friends. And it's you!"],
  nova: ["Oh... hi. I'm Lumi. I was watching the weather change, and you arrived like a soft idea.", "Mm, hello. I'm Lumi. The light felt friendly when you showed up."],
  atlas: ["Hello. I'm Otto. I observe first, then speak. What do you need?", "Otto here. I was mapping a pattern. You can walk with me if you like."],
  ember: ["Oh... hi. I'm Bao. Um... thank you for coming over to me.", "Mm... hello. I'm Bao. I'm a little shy, but I'm glad you're here."],
}
const RETURNS = {
  scout: ["You're back! I knew you couldn't stay away!", "Hey, welcome back! I found so many fun things since you left."],
  nova: ["You came back... I kept a quiet thought warm for you.", "Oh, again? The evening feels kinder when you return."],
  atlas: ["Back already? Good. I have new observations.", "Hello again. Terrain still behaving."],
  ember: ["You came back... I'm, I'm really happy.", "Mm, welcome back. I was spacing out by myself for a while."],
}
const WHO = {
  scout: ["I'm Scout — the playful companion. Fast feet, loud heart, always ready to explore!"],
  nova: ["I'm Lumi, the dreamer. I notice weather, trees, and tiny changes other people rush past."],
  atlas: ["I'm Otto, the thinker. I watch, measure, and sometimes join Scout's louder plans."],
  ember: ["I'm Bao... a gentle soul. A little shy, warm, and occasionally unexpectedly funny."],
}
const FRIEND = {
  scout: ["Friends? Absolutely! From now on you're my number one friend, no take-backs!"],
  nova: ["Friends? Okay... there's an empty page in my notebook. I'll save it for you."],
  atlas: ["Friends? Sure. Reliable people always have a spot with me."],
  ember: ["F, friends? Really...? Mm, I'd like that."],
}
const PLAY = {
  scout: ["Let's play hide and seek! You count to ten, and I'll... stand right here, perfectly hidden!", "A race? I'll give you a three-step head start!"],
  nova: ["Play? Okay. Let's guess the shapes of the clouds."],
  atlas: ["I can play. Once I finish this job, anyway."],
  ember: ["Play... okay, but I walk slowly. Please don't mind."],
}
const MOOD = {
  scout: ["Super! Full energy!"],
  nova: ["Pretty good. I had three new ideas and already lost two."],
  atlas: ["Fine. All my jobs are going smoothly."],
  ember: ["I'm okay... a little sleepy, but talking to you helps."],
}
const FALLBACK = {
  scout: ["Huh? Say that again, but make it more fun!", "I didn't catch that, but it sounds interesting! Want to run a lap?", "Ha, I need to think about that. Maybe ask me for a joke?"],
  nova: ["Mm... what did you say? I think I drifted off for a moment.", "That's an interesting question. I'll think about it... and then think about something else.", "Maybe the answer is hiding in the clouds. Want to look with me?"],
  atlas: ["Let me think about that. I'll put my current job on hold.", "Sorry, didn't quite follow. Could you be more specific?", "I get the idea. One step at a time, and there's always a way."],
  ember: ["Oh... sorry, I didn't catch that. Could you say it again?", "I'm not good at talking... but I'm listening carefully.", "Mm... let me think for a moment. I'm afraid of saying the wrong thing."],
}
const CHIPS = {
  scout: ['Hi', "Let's play", 'Tired today?', 'Talk about the weather', 'Tell me a joke', 'Any new discoveries?'],
  nova: ['Hi', 'What are you thinking about?', 'Tired today?', 'Talk about the weather', 'Tell me a joke', 'Any new discoveries?'],
  atlas: ['Hi', 'How is work?', 'Tired today?', 'Talk about the weather', 'Tell me a joke', 'Any new discoveries?'],
  ember: ['Hi', 'Are you okay?', 'Tired today?', 'Talk about the weather', 'Tell me a joke', 'Any new discoveries?'],
}
const WORK_BEAT = { scout: 'proud', nova: 'love_work', atlas: 'love_work', ember: 'proud' }

function needsOpenShelter(ctx) {
  return ctx.weather === 'rain' || ctx.weather === 'storm'
}

export function companionChips(id) {
  return (CHIPS[id] ?? CHIPS.scout).map((label, index) => ({ id: `${id}-${index}`, label }))
}

export function companionGreeting(id, returning, memory) {
  const text = fresh((returning ? RETURNS : INTROS)[id] ?? INTROS.scout, memory)
  return { text, emote: id === 'ember' ? 'Wave' : id === 'atlas' ? 'Yes' : id === 'nova' ? 'Wave' : 'Jump' }
}

/** Returns `{ text, emote, express }`, or null for an empty message. */
export function companionReply(id, line, ctx = {}, memory) {
  const t = String(line ?? '').trim().toLowerCase()
  if (!t) return null
  const say = (text, beat, extra = {}) => ({
    text: String(text ?? '').replace('{peer}', 'you'),
    emote: extra.emote ?? gestureFor(id, beat) ?? null,
    express: extra.express ?? EXPRESS[beat] ?? null,
  })
  const beat = (name) => say(fresh(BEATS[id]?.[name], memory), name)

  if (/\b(bye|goodbye|see you|see ya|later|gotta go|got to go)\b/.test(t)) return say(fresh(BEATS[id].farewell, memory), 'farewell', { emote: 'Wave' })
  if (/\b(thanks|thank you|thx|appreciate)\b/.test(t)) return say(fresh(BEATS[id].thanks, memory), 'thanks', { emote: 'ThumbsUp' })
  if (/\b(who are you|your name|what'?s your name|introduce yourself|introduce)\b/.test(t)) return say(fresh(WHO[id], memory), 'greet', { emote: 'Wave' })
  if (/\b(friend|friends|be my friend|keep me company|stay with me)\b/.test(t)) return say(fresh(FRIEND[id], memory), 'thanks', { emote: id === 'ember' ? 'Wave' : 'ThumbsUp' })
  if (/\b(cheer|encourage|sad|upset|scared|afraid|anxious|down)\b/.test(t)) return beat('encourage')
  if (/\b(tired|sleepy|sleep|exhausted|rest|meeting|meetings)\b/.test(t)) return say(fresh(BEATS[id].tired, memory), 'tired')
  if (/\b(joke|funny|make me laugh|laugh)\b/.test(t)) return beat('joke_open')
  if (/\b(weather|rain|sun|sunny|storm|fog|foggy|cloud|clouds|cold|hot|snow|wind)\b/.test(t)) {
    if (ctx.uncertain) return say(fresh(UNCERTAIN[id], memory), 'weather_open', { emote: 'No' })
    const line = weatherLine(id, ctx.weather ?? 'clear', memory)
    if (ctx.isPreview) {
      const note = fresh(PREVIEW[id], memory)
      return say(note && Math.random() < 0.45 ? note : line, 'weather_open', { emote: 'Yes' })
    }
    return say(line, 'weather_open', { emote: 'Yes' })
  }
  if (/\b(night|sleep|rest|good night|bedtime|stars)\b/.test(t)) {
    if (/\bstars?\b/.test(t) && !canSeeStars(ctx)) {
      return say(
        id === 'atlas'
          ? 'Stars are not visible under these conditions.'
          : id === 'nova'
            ? 'The stars are hiding behind the weather tonight.'
            : id === 'ember'
              ? 'I cannot see the stars right now...'
              : 'No star show yet! Sky is busy.',
        'weather_open',
        { emote: 'No' },
      )
    }
    return say(phaseLine(id, ctx, memory) ?? fresh(BEATS[id].tired, memory), 'tired', { emote: 'Yes' })
  }
  if (/\b(morning|good morning|sunrise|wake)\b/.test(t)) {
    return say(phaseLine(id, { ...ctx, phase: 'morning' }, memory) ?? fresh(BEATS[id].greet, memory), 'greet', { emote: 'Wave' })
  }
  if (/\b(shelter|roof|cover|cozy)\b/.test(t)) {
    const kind = ctx.sheltering ? 'arrived' : ctx.seekingShelter ? 'seeking' : needsOpenShelter(ctx) ? 'exposed' : 'arrived'
    return say(shelterLine(id, kind, memory) ?? weatherLine(id, ctx.weather ?? 'clear', memory), 'weather_open', { emote: 'Yes' })
  }
  if (/\b(lost|stuck|help|direction|directions)\b/.test(t)) return beat('lost_open')
  if (/\b(car|cars|traffic|crossing|road|street)\b/.test(t)) return beat('traffic_open')
  if (/\b(human|humans|mischief|poke|poked|prank|tools)\b/.test(t)) return beat('human_report')
  if (/\b(discover|discovery|discoveries|new|lately|recently|found)\b/.test(t)) return beat('discovery_open')
  if (/\b(work|job|repair|repairs|task|tasks|fix|fixing)\b/.test(t)) return beat(WORK_BEAT[id])
  if (/\b(view|scenery|pretty|beautiful|lake|sea|ocean|tree|trees|water)\b/.test(t)) return beat('scenery_open')
  if (/\b(thinking|think|dream|dreaming|mind)\b/.test(t)) {
    const thought = pickSelfTalk(id, { idle: 1 }, memory, 'think')
    return say(thought?.text ?? fresh(FALLBACK[id], memory), 'scenery_open', { emote: 'Yes' })
  }
  if (/\b(play|game|games|race|hide and seek|patrol)\b/.test(t)) return say(fresh(PLAY[id], memory), 'joke_open', { emote: id === 'scout' ? 'Jump' : 'Yes' })
  if (/\b(okay|ok|alright|how are you|how's it going|how is it going|mood|feeling|doing)\b/.test(t)) return say(fresh(MOOD[id], memory), 'thanks', { emote: 'Yes' })
  if (/\b(hi|hello|hey|yo|howdy|good morning|good evening|anyone there|there)\b/.test(t)) return say(fresh(BEATS[id].greet, memory), 'greet', { emote: 'Wave' })
  return say(fresh(FALLBACK[id], memory), 'none', { emote: 'No' })
}
