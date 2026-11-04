/**
 * A small, human-checkable phrasebook generated from public translation
 * providers. Machine translations are a starting point, not a final word.
 */
export const PHRASE_CATEGORIES = [
  {
    id: 'greetings',
    name: 'Greetings',
    description: 'The first words through the door.',
    symbol: '☀',
  },
  {
    id: 'conversation',
    name: 'Conversation',
    description: 'Find a voice, make a connection.',
    symbol: '◌',
  },
  {
    id: 'travel',
    name: 'Getting around',
    description: 'Markets, roads and new places.',
    symbol: '⌖',
  },
  {
    id: 'food',
    name: 'Food & drink',
    description: 'At the table, in good company.',
    symbol: '◒',
  },
  {
    id: 'emergency',
    name: 'Help',
    description: 'When you need to be understood.',
    symbol: '✚',
  },
];

export const PHRASES = [
  {
    "id": "welcome",
    "en": "Welcome",
    "category": "greetings",
    "translations": {
      "twi": "Akwaaba",
      "fat": "Akwaaba",
      "ewe": "Woezɔ̃",
      "gaa": "Afeee noko",
      "dag": "Labiɛli.",
      "gur": "Zaarɛ",
      "kus": "Sʋ'ʋŋa."
    }
  },
  {
    "id": "good-morning",
    "en": "Good morning",
    "category": "greetings",
    "translations": {
      "twi": "Mema wo akye",
      "fat": "Me ma wo akye.",
      "ewe": "Ŋdi",
      "gaa": "Ojekoo",
      "dag": "Asibaasi.",
      "gur": "Bulika",
      "kus": "Sunsan'aŋ."
    }
  },
  {
    "id": "good-afternoon",
    "en": "Good afternoon",
    "category": "greetings",
    "translations": {
      "twi": "Mema wo aha",
      "fat": "Ahomgyeber",
      "ewe": "Ŋdᴐ",
      "gaa": "Minaaokoo",
      "dag": "Antire.",
      "gur": "Wuntɛɛga",
      "kus": "Nintaŋ sʋ'ʋŋa."
    }
  },
  {
    "id": "good-evening",
    "en": "Good evening",
    "category": "greetings",
    "translations": {
      "twi": "Mema wo adwo",
      "fat": "Eye ewimbir",
      "ewe": "Fiɛ̃",
      "gaa": "Oshwee",
      "dag": "Aninwula.",
      "gur": "Zaanuurɛ",
      "kus": "Zaam sʋ'ʋŋa."
    }
  },
  {
    "id": "how-are-you",
    "en": "How are you?",
    "category": "greetings",
    "translations": {
      "twi": "Wo ho te sɛn?",
      "fat": "Wo ho tse dɛn?",
      "ewe": "Efɔ̃a?",
      "gaa": "Te oyɔɔ tɛŋŋ?",
      "dag": "Di chaŋ wula?",
      "gur": "La ani ŋwani?",
      "kus": "Fʋ an wala?"
    }
  },
  {
    "id": "i-am-fine",
    "en": "I am fine.",
    "category": "greetings",
    "translations": {
      "twi": "Me ho yɛ.",
      "fat": "Me ho ye.",
      "ewe": "Meli nyuie.",
      "gaa": "Hiyɛ jogbaŋŋ.",
      "dag": "N mali alaafee.",
      "gur": "Mam ani suŋa.",
      "kus": "M an sʋ'ʋŋa."
    }
  },
  {
    "id": "thank-you",
    "en": "Thank you.",
    "category": "greetings",
    "translations": {
      "twi": "Meda wo ase.",
      "fat": "Medaase.",
      "ewe": "Akpe na wò.",
      "gaa": "Oyiwaladɔŋŋ.",
      "dag": "M-paɣiri a.",
      "gur": "N pu'usɛ ya.",
      "kus": "M pʋ'ʋsif."
    }
  },
  {
    "id": "goodbye",
    "en": "Goodbye.",
    "category": "greetings",
    "translations": {
      "twi": "Akyire.",
      "fat": "Nantsew yi.",
      "ewe": "De nyuie.",
      "gaa": "Kɛ efee.",
      "dag": "Niŋmiya suhupiɛlli.",
      "gur": "Pooren.",
      "kus": "Fʋ ya'a ɛɛnti bɛnɛ sʋ'ʋŋa."
    }
  },
  {
    "id": "your-name",
    "en": "What is your name?",
    "category": "conversation",
    "translations": {
      "twi": "Wo din de sɛn?",
      "fat": "Wo dzin nye dɛn?",
      "ewe": "Ŋkɔwò ɖɛ?",
      "gaa": "Te atsɔɔ bo teŋŋ?",
      "dag": "A yuli n-nyɛ a yuli?",
      "gur": "Fu yu'urɛ de la yu'urɛ?",
      "kus": "Fʋ yʋ'ʋr an bɔ?"
    }
  },
  {
    "id": "my-name",
    "en": "My name is Ama.",
    "category": "conversation",
    "translations": {
      "twi": "Me din de Ama.",
      "fat": "Me dzin yɛ Ama.",
      "ewe": "Nye ŋkɔe nye Ama.",
      "gaa": "Atsɛɔ mi Ama.",
      "dag": "N yuli n-nyɛ Ama.",
      "gur": "Ma yu'urɛ de la Ama.",
      "kus": "M yʋ'ʋr an Ama."
    }
  },
  {
    "id": "speak-english",
    "en": "Do you speak English?",
    "category": "conversation",
    "translations": {
      "twi": "So woka Borɔfo kasa?",
      "fat": "So woka Borɔfo?",
      "ewe": "Èdoa Eŋlisigbea?",
      "gaa": "Ani owieɔ Blɔfo?",
      "dag": "A baŋdi alibarika yɛtɔɣa?",
      "gur": "Fum tɔgeri solemiine mɛ?",
      "kus": "Fʋ pian'adnɛ solemiine?"
    }
  },
  {
    "id": "dont-understand",
    "en": "I don't understand.",
    "category": "conversation",
    "translations": {
      "twi": "Mente aseɛ.",
      "fat": "Mentse ase.",
      "ewe": "Nye mese egɔme o.",
      "gaa": "Enuuu shishi.",
      "dag": "N je.",
      "gur": "Mam ka bɔkɛ.",
      "kus": "M pʋ gban'e gban'ar."
    }
  },
  {
    "id": "how-much",
    "en": "How much is this?",
    "category": "travel",
    "translations": {
      "twi": "Eyi yɛ dodow ahe?",
      "fat": "Iyi dodow yɛ ahe?",
      "ewe": "Ga home nenie nye esia?",
      "gaa": "Enɛ ji enyiɛ?",
      "dag": "Ala n-nyɛ dimbɔŋɔ?",
      "gur": "Dina de la ŋwani?",
      "kus": "Nɛ' an ala?"
    }
  },
  {
    "id": "market",
    "en": "Where is the market?",
    "category": "travel",
    "translations": {
      "twi": "Ɛhe na gua no wɔ?",
      "fat": "Gua no wɔ he?",
      "ewe": "Afikae asitsaƒea le?",
      "gaa": "Nɛgbɛ ji jara lɛ?",
      "dag": "Daa baa ni?",
      "gur": "Da'a la boi la bɛ?",
      "kus": "Da'a la bɛnɛ bɛ?"
    }
  },
  {
    "id": "taxi",
    "en": "I need a taxi.",
    "category": "travel",
    "translations": {
      "twi": "Mehia taksi.",
      "fat": "Mehia teaseɛnam.",
      "ewe": "Mehiã taksi.",
      "gaa": "Taksi he miihia mi.",
      "dag": "N bɔrila tampiɔŋ.",
      "gur": "Mam eeri la 'taxi'.",
      "kus": "M bɔɔdnɛ taxi."
    }
  },
  {
    "id": "toilet",
    "en": "Where is the toilet?",
    "category": "travel",
    "translations": {
      "twi": "Ɛhe na tiafi no wɔ?",
      "fat": "Ebɛnadze na egyananbea no wɔ?",
      "ewe": "Afikae nugododeƒea le?",
      "gaa": "Nɛgbɛ ji toilet lɛ?",
      "dag": "Wɔbigu maa baa ni?",
      "gur": "Wuntɛɛŋa la boi la bɛ?",
      "kus": "Fʋ ya'a an bɛ?"
    }
  },
  {
    "id": "hungry",
    "en": "I am hungry.",
    "category": "food",
    "translations": {
      "twi": "Ɔkɔm de me.",
      "fat": "Ɔkɔm dze me.",
      "ewe": "Dɔ le wuyem.",
      "gaa": "Hɔmɔ miiye mi.",
      "dag": "Kum mali ma mi.",
      "gur": "Mam kom n duni.",
      "kus": "M kɔn'ɔsnɛ fʋ."
    }
  },
  {
    "id": "delicious",
    "en": "This is delicious.",
    "category": "food",
    "translations": {
      "twi": "Eyi yɛ dɛ.",
      "fat": "Iyi yɛ dɛw.",
      "ewe": "Esia vivina ŋutɔ.",
      "gaa": "Enɛ ŋɔɔ waa.",
      "dag": "Dimbɔŋɔ nyaɣisa.",
      "gur": "Dina za'asum mɛ.",
      "kus": "Nɛ'ɛŋa anɛ dinɛ sʋ'ʋŋa."
    }
  },
  {
    "id": "help",
    "en": "Help!",
    "category": "emergency",
    "translations": {
      "twi": "Boa!",
      "fat": "Mboa!",
      "ewe": "Kpekpeɖeŋu!",
      "gaa": "Wamɔ!",
      "dag": "sɔŋm’!",
      "gur": "Suŋɛ!",
      "kus": "Sʋŋidi!"
    }
  },
  {
    "id": "doctor",
    "en": "I need a doctor.",
    "category": "emergency",
    "translations": {
      "twi": "Mehia oduruyɛfo.",
      "fat": "Mihia dɔkta.",
      "ewe": "Mehiã ɖɔkta.",
      "gaa": "Datrɛfonyo he miihia mi.",
      "dag": "M bɔrila dokta.",
      "gur": "Mam eeri la dɔgeta.",
      "kus": "M bɔɔdnɛ du'ata."
    }
  }
];

export const PHRASES_BY_CATEGORY = new Map(
  PHRASE_CATEGORIES.map((category) => [
    category.id,
    PHRASES.filter((phrase) => phrase.category === category.id),
  ]),
);
