"""The chakra table: names, traditions, colours, notes in plain words, and the rule that places each one on the body.

A place rule (build-time only; the file stores the resulting place, see place.py):
  'CV17'                          the acupoint place itself (on the skin); 'PC8.{S}' is filled in with each side
  ('skin', p, 'front'|'back')     the outer skin nearest point p, facing that way
  ('level', p, 'front'|'back')    the skin straight in front of point p, or straight behind it
  ('within', A, B, t)             within: a fraction t of the way from address A to address B; t may instead be a point,
                                  and then the fraction is the one at that point's depth (front to back)
  ('spine', A, B)                 within: where the line from A to B crosses the spine's centre line (bones.json)
  ('offset', rule, metres)        off the skin by that much along its outward direction (negative: into the body);
                                  rule may be ('mid', a, b), halfway between two acupoint places
  ('L'|'R', rule)                 a chakra on one side only
A point p: an acupoint place id, ('mid', p, q), ('eye',) the centre of the eye on that side, or any address rule.
"""

SOURCES = [
    {'id': 'scn', 'title': 'Ṣaṭ-cakra-nirūpaṇa ("Description of the six centres"), Pūrṇānanda, 1577; tr. Arthur Avalon (John Woodroffe), The Serpent Power, 1919',
     'url': 'https://www.wisdomlib.org/hinduism/book/shat-cakra-nirupana-english',
     'used': 'the six centres in the central channel of the spine and the thousand-petalled lotus above it: their places, petals and classical colours; '
             'from Avalon\'s introduction (other tantras): the minor lotuses Lalanā, Manas and Soma, and the eight-petalled heart lotus (v. 22)'},
    {'id': 'satyananda', 'title': 'Swami Satyananda Saraswati, Kundalini Tantra, Bihar School of Yoga, 1984',
     'used': 'each chakra in the spine with a trigger point (kshetram) on the front of the body; Bindu at the top back of the head; Lalanā at the soft palate'},
    {'id': 'rainbow', 'title': 'The rainbow colours, red to violet: colour healers of the 1920s to 1950s (Ivah Bergh Whitten, Roland Hunt, S.G.J. Ouseley); '
                               'joined to the chakras\' meanings by Ken Dychtwald, Bodymind, 1977; popularised by Anodea Judith, Wheels of Life, 1987. '
                               'History: Kurt Leland, Rainbow Body, 2016',
     'url': 'https://www.theosophical.org/publications/quest-magazine/the-rainbow-body-how-the-western-chakra-system-came-to-be',
     'used': 'the seven colours of the major chakras; a 20th-century convention, not classical'},
    {'id': 'leadbeater', 'title': 'C. W. Leadbeater, The Chakras, Theosophical Publishing House, 1927',
     'used': 'the chakras as wheels at the surface of the body, each with a stalk to the spine; the spleen chakra in place of the sacral'},
    {'id': 'bailey', 'title': 'Alice A. Bailey, Esoteric Healing (A Treatise on the Seven Rays, vol. IV), Lucis, 1953',
     'url': 'https://archive.org/details/AliceABaileyATreatiseOnTheSevenRays',
     'used': 'the 21 minor centres and their places; the alta major centre at the base of the skull'},
    {'id': 'brennan', 'title': 'Barbara Ann Brennan, Hands of Light, Bantam, 1987',
     'used': 'the same 21 minor chakras as Bailey, carried into modern energy healing'},
    {'id': 'newage', 'title': 'Modern energy healing (1980s on): e.g. Rosalyn Bruyère, Wheels of Light, 1989; Patricia Mercier, The Chakra Bible, 2007',
     'used': 'chakras not in the classical or Theosophical lists (the joints, Earth Star, Soul Star, the higher heart) and their colours: '
             'common teaching, with no single authority; distances and colours vary from book to book'},
    {'id': 'tibetan', 'title': 'Tibetan Buddhist completion-stage practice (the Six Yogas of Nāropa, inner heat): Tsongkhapa\'s commentary, tr. Glenn Mullin, '
                               'The Practice of the Six Yogas of Naropa, 2006; Lama Thubten Yeshe, The Bliss of Inner Fire, 1998',
     'url': 'https://www.tibetanbuddhistencyclopedia.com/en/wiki/Wheels',
     'used': 'the five channel-wheels on the central channel, their places and spokes; colours by the five Buddha families '
             '(other lineages colour them differently)'},
    {'id': 'cross', 'title': 'John R. Cross, Acupuncture and the Chakra Energy System, North Atlantic Books, 2008; as used in C. Chase, Medical Acupuncture 30(4), 2018',
     'url': 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6106753',
     'used': 'a front (Conception vessel) and a back (Governor vessel) acupoint for each major chakra; modern'},
]

# the colour words a record may use; the explorer gives each a hue
COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet', 'white', 'turquoise', 'brown']  # checked here; not stored in the file

BROW = ('skin', ('mid', 'BL2.L', 'BL2.R'), 'front')   # between the eyebrows (the extra point Yintang, not among the 361)
MAIN = ['scn', 'satyananda', 'rainbow', 'cross']
BAILEY = 'One of the 21 minor centres in Alice Bailey\'s list (1953), which Barbara Brennan\'s follows.'

CHAKRAS = [
    # ---- major: the seven of the modern system (the classical six and the crown, with the 20th-century rainbow colours)
    dict(id='muladhara', name='Root', romanized='Mūlādhāra', script='मूलाधार', group='major', sources=MAIN, colour='red', petals=4,
         rule=('within', 'CV1', 'GV1', 0.5), points=['CV1', 'GV1'],
         where='At the base of the spine, between the anus and the genitals.',
         note='The base: earth and steadiness. The classical text gives it crimson petals around a yellow square.'),
    dict(id='svadhisthana', name='Sacral', romanized='Svādhiṣṭhāna', script='स्वाधिष्ठान', group='major', sources=MAIN, colour='orange', petals=6,
         rule=('spine', 'CV6', ('level', 'CV6', 'back')), points=['CV6', 'GV3'],
         where='In the spine at the top of the sacrum, level with the lower belly, below the navel.',
         note='Water and feeling. The classical text puts it lower, at the root of the genitals, with vermilion petals.'),
    dict(id='manipura', name='Solar plexus', romanized='Maṇipūra', script='मणिपूर', group='major', sources=MAIN, colour='yellow', petals=10,
         rule=('spine', 'CV12', 'GV6'), points=['CV12', 'CV14', 'GV6'],
         where='In the spine level with the upper belly, between the navel and the breastbone.',
         note='Fire and will. The classical text puts it at the navel, with petals the colour of a rain cloud.'),
    dict(id='anahata', name='Heart', romanized='Anāhata', script='अनाहत', group='major', sources=MAIN, colour='green', petals=12,
         rule=('spine', 'CV17', ('level', 'CV17', 'back')), points=['CV17', 'GV10'],
         where='In the spine level with the middle of the chest, between the nipples.',
         note='Air and love. Anahata means "unstruck": a sound not made by striking. The classical text gives it red petals.'),
    dict(id='vishuddha', name='Throat', romanized='Viśuddha', script='विशुद्ध', group='major', sources=MAIN, colour='blue', petals=16,
         rule=('spine', ('level', 'GV14', 'front'), 'GV14'), points=['CV22', 'GV14'],
         where='In the neck, behind the throat, at the base of the neck bones.',
         note='Space and voice. The classical text gives it smoky purple petals.'),
    dict(id='ajna', name='Third eye', romanized='Ājñā', script='आज्ञा', group='major', sources=MAIN, colour='indigo', petals=2,
         rule=('within', BROW, ('level', BROW, 'back'), 0.45), points=['GV16'],
         where='Within the head, behind the point between the eyebrows.',
         note='The mind and inner sight; Ajna means "command". Its point on the brow, Yintang, is an extra point, not one of the 361. The classical text calls it white.'),
    dict(id='sahasrara', name='Crown', romanized='Sahasrāra', script='सहस्रार', group='major', sources=MAIN, colour='violet', petals=1000,
         rule='GV20', points=['GV20'],
         where='At the top of the head.',
         note='The thousand-petalled lotus, at or just above the crown. The classical text calls it white, not violet.'),

    # ---- minor: classical tantric lotuses (from other tantras, via Avalon; Bindu as Satyananda places it)
    dict(id='lalana', name='Lalanā', romanized='Lalanā', script='ललना', group='minor', sources=['scn', 'satyananda'], colour='red', petals=12,
         rule=('within', ('level', 'GV25', 'front'), ('level', 'GV25', 'back'), 0.58), points=[],
         where='Within the head, at the root of the palate, behind the nose.',
         note='The palate lotus, also called Tālu: a red lotus of twelve petals below the third eye, where nectar from Bindu is said to collect.'),
    dict(id='manas', name='Manas', romanized='Manas', script='मनस्', group='minor', sources=['scn'], colour=None, petals=6,
         rule=('within', ('skin', ('mid', 'GV24', BROW), 'front'), 'GV18', 0.4), points=[],
         where='Within the head, just above the third eye.',
         note='The mind lotus: six petals above Ajna, the senses and the thinking mind.'),
    dict(id='soma', name='Soma', romanized='Soma', script='सोम', group='minor', sources=['scn'], colour='white', petals=16,
         rule=('within', 'GV24', 'GV19', 0.35), points=[],
         where='Within the head, above the mind lotus, behind the top of the forehead.',
         note='The moon lotus: sixteen petals above Manas, from which nectar is said to flow.'),
    dict(id='bindu', name='Bindu', romanized='Bindu visarga', script='बिन्दु विसर्ग', group='minor', sources=['satyananda'], colour=None, petals=None,
         rule='GV19', points=['GV19'],
         where='At the top of the back of the head, where a tuft of hair is traditionally left.',
         note='Bindu means "a drop" or "a point": where the moon\'s nectar is said to fall from. In the older texts it lies within the crown.'),
    dict(id='hrit', name='Hṛt padma', romanized='Hṛt padma', script='हृत् पद्म', group='minor', sources=['scn'], colour='red', petals=8,
         rule=('within', 'CV16', ('level', 'CV16', 'back'), 0.45), points=['CV16'],
         where='Within the chest, just below the heart chakra.',
         note='The heart lotus: eight red petals below Anahata, the place of inner worship (also called Ānanda-kanda).'),

    # ---- minor: Bailey's 21 centres (Brennan's minor chakras), merged where they share a place
    dict(id='hand', name='Palm', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='PC8.{S}', points=['PC8'],
         where='The centre of the palm.',
         note=BAILEY + ' Hands-on healing works through it; the acupoint Laogong is here.'),
    dict(id='foot', name='Sole', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='KI1.{S}', points=['KI1'],
         where='The sole, in the hollow in front of the middle of the foot.',
         note=BAILEY + ' The acupoint Yongquan, "bubbling spring", is here.'),
    dict(id='behind-knee', name='Back of the knee', romanized=None, script=None, group='minor', sources=['bailey', 'brennan', 'newage'], colour=None, petals=None,
         rule='BL40.{S}', points=['BL40'],
         where='The back of the knee, in the middle of the crease.',
         note=BAILEY + ' Modern teaching also counts the knees among the joint chakras.'),
    dict(id='ear', name='Ear', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='SI19.{S}', points=['SI19'],
         where='In front of the ear, near the jaw joint.',
         note=BAILEY),
    dict(id='eye', name='Eye', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule=('within', ('skin', ('eye',), 'front'), ('level', ('skin', ('eye',), 'front'), 'back'), 0.2), points=[],
         where='Within the head, just behind the eye.',
         note=BAILEY),
    dict(id='breast', name='Breast', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='ST15.{S}', points=['ST15'],
         where='The chest, just above the breast.',
         note=BAILEY + ' With the collarbone centre it makes a triangle.'),
    dict(id='collarbones', name='Collarbones', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='CV22', points=['CV22'],
         where='The notch above the breastbone, where the collarbones meet.',
         note=BAILEY),
    dict(id='higher-heart', name='Higher heart', romanized=None, script=None, group='minor', sources=['bailey', 'brennan', 'newage'], colour='turquoise', petals=None,
         rule='CV20', points=['CV20'],
         where='The upper breastbone, between the heart and the throat, over the thymus.',
         note='Bailey places a strong centre near the thymus; later teachers call it the higher heart or thymus chakra, often turquoise.'),
    dict(id='liver', name='Liver', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule=('R', 'LR14.R'), points=['LR14'],
         where='The right side of the chest, at the lower ribs, over the liver.',
         note=BAILEY),
    dict(id='spleen', name='Spleen', romanized=None, script=None, group='minor', sources=['bailey', 'brennan', 'leadbeater'], colour=None, petals=None,
         rule=('L', 'LR13.L'), points=['LR13'],
         where='The left side, below the ribs, over the spleen.',
         note='Bailey counts two centres here, one over the other. Leadbeater counted the spleen among the major chakras, in place of the sacral.'),
    dict(id='stomach', name='Stomach', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule=('L', 'ST21.L'), points=['ST21'],
         where='The upper belly, a little left of the midline, over the stomach.',
         note=BAILEY),
    dict(id='gonad', name='Gonad', romanized=None, script=None, group='minor', sources=['bailey', 'brennan'], colour=None, petals=None,
         rule='ST29.{S}', points=['ST29'],
         where='The lower belly, to each side, just above the pubic bone.',
         note=BAILEY + ' Placed here as for the ovaries.'),
    dict(id='alta-major', name='Alta major', romanized=None, script=None, group='minor', sources=['bailey', 'newage'], colour=None, petals=None,
         rule='GV16', points=['GV16', 'GB20'],
         where='The back of the head, at the base of the skull.',
         note='Bailey\'s third head centre, over the top of the spine. Modern teachers call it a link between the brow and the spine.'),

    # ---- minor: modern joint chakras
    dict(id='elbow', name='Elbow', romanized=None, script=None, group='minor', sources=['newage'], colour=None, petals=None,
         rule='PC3.{S}', points=['PC3'],
         where='The inside of the elbow, in the crease.',
         note='A joint chakra of modern energy healing (where bone meets bone); not in the older lists.'),
    dict(id='shoulder', name='Shoulder', romanized=None, script=None, group='minor', sources=['newage'], colour=None, petals=None,
         rule='LI15.{S}', points=['LI15'],
         where='The front of the shoulder tip.',
         note='A joint chakra of modern energy healing; not in the older lists.'),
    dict(id='hip', name='Hip', romanized=None, script=None, group='minor', sources=['newage'], colour=None, petals=None,
         rule='GB29.{S}', points=['GB29'],
         where='The side of the hip, over the hip joint.',
         note='A joint chakra of modern energy healing; not in the older lists.'),

    # ---- minor: beyond the body (modern)
    dict(id='earth-star', name='Earth Star', romanized=None, script=None, group='minor', sources=['newage'], colour='brown', petals=None,
         rule=('offset', ('mid', 'KI1.L', 'KI1.R'), 0.30), points=['KI1'],
         where='Below the feet, about a foot (30 cm) down, in the ground.',
         note='A modern chakra beyond the body, said to ground it. Books put it 15 to 45 cm down and colour it brown, black or magenta.'),
    dict(id='soul-star', name='Soul Star', romanized=None, script=None, group='minor', sources=['newage'], colour='white', petals=None,
         rule=('offset', 'GV20', 0.15), points=['GV20'],
         where='Above the head, about a hand\'s length (15 cm) up.',
         note='A modern chakra beyond the body, said to link it to the soul. Books put it 15 to 60 cm up, white or magenta.'),

    # ---- minor: the Tibetan channel-wheels, on the central channel just in front of the spine
    dict(id='khorlo-crown', name='Crown wheel', romanized='dewa chenpo khorlo', script='བདེ་བ་ཆེན་པོའི་འཁོར་ལོ', group='minor', sources=['tibetan'], colour='white', petals=32,
         rule=('offset', 'GV20', -0.03), points=['GV20'],
         where='Within the top of the head, on the central channel.',
         note='The wheel of great bliss, 32 spokes, pointing down.'),
    dict(id='khorlo-throat', name='Throat wheel', romanized='longchö khorlo', script='ལོངས་སྤྱོད་ཀྱི་འཁོར་ལོ', group='minor', sources=['tibetan'], colour='red', petals=16,
         rule=('within', ('level', 'GV14', 'front'), 'GV14', 0.45), points=[],
         where='Within the throat, on the central channel.',
         note='The wheel of enjoyment, 16 spokes, pointing up.'),
    dict(id='khorlo-heart', name='Heart wheel', romanized='chökyi khorlo', script='ཆོས་ཀྱི་འཁོར་ལོ', group='minor', sources=['tibetan'], colour='blue', petals=8,
         rule=('within', 'CV17', ('level', 'CV17', 'back'), 0.55), points=['CV17'],
         where='Within the chest, between the breasts, on the central channel.',
         note='The wheel of dharma, 8 spokes, pointing down. Some lineages see it white.'),
    dict(id='khorlo-navel', name='Navel wheel', romanized='trulpé khorlo', script='སྤྲུལ་པའི་འཁོར་ལོ', group='minor', sources=['tibetan'], colour='yellow', petals=64,
         rule=('within', 'CV4', ('level', 'CV4', 'back'), 0.55), points=['CV4'],
         where='Within the belly, four finger-widths below the navel, on the central channel.',
         note='The wheel of emanation, 64 spokes, pointing up; inner heat (tummo) is kindled here. Some lineages see it red.'),
    dict(id='khorlo-secret', name='Secret wheel', romanized='dekyong khorlo', script='བདེ་སྐྱོང་གི་འཁོར་ལོ', group='minor', sources=['tibetan'], colour='green', petals=32,
         rule=('within', 'CV2', ('level', 'CV2', 'back'), 0.5), points=['CV2'],
         where='Within the base of the belly, at the root of the genitals, on the central channel.',
         note='The wheel that sustains bliss, 32 spokes.'),

]
