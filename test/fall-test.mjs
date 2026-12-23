// Falling cards (src/game-fall.js): the matcher against real cards from decks/, against junk, and a whole round of the game
// in a stand-in page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { FALL_CSS, FALL_JS, CLOSE_JS } from '../src/game-fall.js';

const close = new Function(`${CLOSE_JS}return close`)();
const plain = (t) => t.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Every card in the starter decks that the game lets you type, with the other answers of its deck.
const root = new URL('../decks/', import.meta.url), cards = [], byFront = new Map();
// The deck files are not in the public repo, so the tests that need them are skipped there.
const skip = !existsSync(root);
for (const f of (skip ? [] : readdirSync(root)).filter((x) => x.endsWith('.json'))) {
  const deck = JSON.parse(readFileSync(new URL(f, root), 'utf8')).cards;
  deck.forEach((c, n) => {
    const card = { front: c.front, back: c.back, others: deck.filter((x, i) => i !== n && plain(x.back) !== plain(c.back)).map((x) => x.back) };
    if (!byFront.has(c.front)) byFront.set(c.front, card);
    if (c.back.length <= 90 && !/[$]/.test(c.back) && !c.back.endsWith('?')) cards.push(card);
  });
}
const ok = (c, text) => close(text, c.back, c.others, c.front).ok;

// Each row: the question, answers a student could fairly type, and wrong ones. The matcher was tuned on TUNED. LATER was
// written after most of the tuning, from cards picked at random, so its rate is nearer to what a new deck gets.
const TUNED = [
['Plasma',['liquid part of blood with proteins dissolved','mostly water liquid in the blood'],['solid part of blood','blood']],
['In which pregnancy pairing is Rh sensitization a concern?',['rh negative mom... mother and rh positive fetus','negative mother positive fetus'],['rh positive mother carrying rh negative fetus','positive mother negative fetus']],
["What are the body's first line of defense?",['skin and mucous membranes barriers','barriers like skin, mucus membranes'],['white blood cells','defense']],
['Classify immunity from a vaccine: active or passive, natural or artificial?',['artificial active','active artificial','active and artificial immunity'],['passive artificial','natural active immunity','active natural']],
['Frontal bone',['forehead bone','bone in forehead','the forehead'],['bone','back of the head bone']],
['What are the three parts of the sternum, top to bottom?',['manubrium body xiphoid process','manubrium, body, xiphoid'],['manubrium','body process']],
['Carpals',['8 small wrist bones','eight bones in the wrist'],['five bones of the wrist','small bones of the ankle']],
['Fibula',['thin bone next to the shin bone on outer side','thin outer bone beside the shin'],['thick bone beside the shin bone','bone']],
['Is quiet exhalation mainly active or passive, and why?',['passive because muscles relax and lungs recoil','passive, breathing muscles relax and lungs recoil'],['active because muscles contract','active, muscles relax and lungs recoil']],
['Where are the main centers that set the breathing rhythm?',['medulla oblongata in the brainstem','brainstem medulla'],['cerebellum','in the brain']],
['Which enzyme in saliva begins breaking down starch?',['amylase','salivary amylaze'],['lipase','pepsin','enzyme']],
['Name two effects of angiotensin II that raise blood pressure.',['constricts vessels and stimulates aldosterone','constrict blood vessels, aldosterone release'],['dilates vessels and stimulates aldosterone','blood pressure']],
['Steroid hormones are made from what molecule?',['cholestorol','cholesterols'],['glucose','protein']],
['Which part of the adrenal gland releases epinephrine and norepinephrine?',['medulla','the medula'],['cortex','adrenal cortex','adrenal gland']],
['Which valve lies between the left atrium and left ventricle?',['mitral','bicuspid','mitral valve'],['tricuspid','valve','aortic valve']],
['Why does the atrioventricular (AV) node delay the impulse?',['so atria finish contracting and fill the ventricles','lets the atria finish contracting to fill ventricles'],['so ventricles finish contracting and fill the atria','so the atria relax']],
['What causes the second heart sound (dub)?',['semilunar valves closing','semi lunar valves close when ventricles relax'],['semilunar valves opening','av valves closing']],
['Why do many veins have valves?',['pressure is low and valves stop... keep blood from flowing backward','venous pressure low so valves keep blood from flowing backwards'],['pressure is high','to pump blood']],
['Endomysium',['connective tissue around each muscle fiber','thin tissue around individual muscle fiber'],['connective tissue around the whole muscle','muscle']],
['Neuromuscular junction',['synapse between motor neuron and muscle fiber','where a motor neuron synapses with skeletal muscle fiber'],['synapse between sensory neuron and muscle fiber','two neurons']],
['Which dome-shaped muscle is the main muscle of quiet breathing in?',['diaphram','the diaphragm'],['heart','muscle']],
['What travels through the dorsal root of a spinal nerve?',['sensory signals to the spinal cord','sensory signals going into the cord'],['motor signals into the spinal cord','sensory signals out of the spinal cord']],
['Which photoreceptors work best in dim light?',['rod','the rods','rod cells'],['cones','photoreceptors']],
['Rough endoplasmic reticulum',['membrane network with ribosomes that modifies new proteins','ribosome studded membrane that modifies proteins'],['smooth membrane that makes lipids','ribosome']],
['What happens to a red blood cell in a hypotonic solution?',['water enters and it swells','it swells and bursts because water enters'],['water leaves and it shrinks','water exits so it swells']],
['What does semiconservative replication mean?',['each dna has one old strand and one new strand','new dna keeps one old strand, one new strand'],['both strands are new','dna']],
['Telomerase',['enzyme that lengthens chromosome ends','lengthens the ends of chromosomes using rna template'],['enzyme that shortens chromosome ends','an enzyme']],
['Keystone species',['species with a much larger effect on its community than its abundance','effect on community larger than its abundance'],['species with a smaller effect on community than its abundance','large species']],
['Directional selection',['selection favors one extreme','favoring one extreme, shifting the average'],['selection favoring both extremes','selection']],
['Sympatric speciation',['new species without geographic separation','new species arise with no geographic separation'],['new species with geographic separation','new species']],
['What is the difference between genotype and phenotype?',['genotype is alleles, phenotype is observable trait','genotype = the alleles; phenotype = the trait observed'],['phenotype is alleles, genotype is observable trait','genotype is the observable trait']],
['Domain',['set of allowed inputs','the allowed inputs','allowed input set'],['set of outputs','the inputs not allowed']],
['Stack ordering rule',['lifo','last in first out','last in, first out'],['first in last out','fifo','first in first out','last']],
['Queue ordering rule',['fifo','first in first out'],['lifo','last in first out','first']],
['List versus tuple: what is the key difference?',['lists can change after creation, tuples cannot','lists can be changed, tuples cant'],['tuples can be changed, lists cannot','lists cannot be changed after creation']],
['Metonymy',['naming something by an associated thing','naming a thing by something closely associated'],['naming something by its opposite','crown']],
['Couplet',['two lines of verse that rhyme','two rhyming lines of verse'],['four lines of verse','lines']],
['Dynamic character',['undergoes significant inner change','someone who undergoes a big inner change','character with significant inner change'],['undergoes no inner change','a character']],
['Verbal irony',['saying one thing but meaning the opposite','say one thing while meaning something different'],['meaning what you say','saying']],
['What is 100 dollars worth after 2 years at 10 percent, compounded yearly?',['121','$121','121 dollars'],['120 dollars','100 dollars','110']],
['Systematic risk',['market risk diversification cannot remove','market wide risk you cant remove by diversification'],['risk diversification can remove','market']],
['Which weights are preferred for WACC: book values or market values?',['market','market value'],['book values','book or market values','book']],
['Accounts payable',['money owed to suppliers','money business owes suppliers for credit purchases'],['money customers owe the business','money']],
['Accrual accounting',['record revenue when earned and expenses when incurred','revenue recorded when earned, expense when incurred'],['records revenue when cash is received','revenue']],
['Adjusting entry when unearned revenue has now been earned',['debit unearned revenue credit revenue','debit unearned, credit revenue'],['credit unearned revenue debit revenue','debit revenue, credit unearned revenue']],
['Atomic number (Z)',['number of protons','protons in the nucleus','how many protons in nucleus'],['number of neutrons in the nucleus','number of electrons']],
['How does atomic radius change down a group?',['gets larger because of more electron shells','atoms get bigger, each row adds an electron shell'],['gets smaller','atoms get smaller because each row adds a shell']],
['Which has the larger lattice energy, NaCl or MgO?',['mgo','mgo because its ions attract more strongly'],['nacl','nacl because its ions attract more']],
['Myelin sheath',['fatty coating on axons that makes signals faster','fatty covering of axons, speeds up signals so they travel faster'],['makes signals travel slower','coating']],
['Acetylcholine',['neurotransmitter that makes muscles contract','makes muscle contract, neurotransmitter'],['neurotransmitter that makes muscles relax','neurotransmitter']],
['Pancreas',['organ that releases insulin and glucagon','releases insulin and glucagon to control blood sugar'],['organ that releases bile','organ']],
['Parietal lobe',['processes touch and pain','lobe for touch temperature and pain'],['lobe that processes vision','lobe']],
["Freud's id",['unconscious drives that seek pleasure','unconscious source of drives seeking immediate pleasure'],['conscious source of drives','the unconscious']],
['Internal locus of control',['belief that your actions determine what happens to you','you believe your own actions determine what happens'],['belief that luck determines what happens to you','belief']],
['Retroactive interference',['new information makes it hard to remember old information','new info gets in way of old information'],['old information gets in the way of remembering new information','information']],
['Primary reinforcer',['reward that satisfies a built in need','satisfies a built in need like food'],['learned reward linked to money','reward']],
['Storage',['keeping information in memory','keep info in memory over time'],['getting information out of memory','memory']],
['The p-value is greater than $\\alpha$. What do you decide?',['do not reject the null','dont reject the null hypothesis','do not reject null hypothesis'],['reject the null hypothesis','reject the null, it does not prove it true']],
['Cyclical unemployment',['joblessness from a downturn in business cycle','unemployment caused by business cycle downturn'],['joblessness caused by new technology','unemployment']],
['Complements',['goods used together','goods that are used together'],['goods used instead of each other','goods']],
['Supply falls, demand stays the same. What happens at equilibrium?',['price rises quantity falls','price goes up and quantity goes down','price increases, quantity decreases'],['price falls and quantity rises','price and quantity rise','quantity rises']],
['Better technology cuts production costs. What happens to the supply curve?',['shifts right','it shifts to the right because units cost less to make'],['shifts left','the supply curve']],
['Price skimming',['launch at high price then lower it','start with a high price then lower it to reach price sensitive buyers'],['launch at a low price then raise it','price']],
['Prefix',['word part added to the beginning','part added to beginning of a word to change its meaning'],['word part added to the end of a term','word']],
['hepat/o',['the liver','livers'],['kidney','heart']],
['-centesis',['puncture to remove fluid','puncturing to remove fluid'],['fluid','surgical removal']],
['Reservoir of infection',['place where a pathogen normally lives','where pathogen normally lives and spreads from'],['place where a pathogen never lives','infection']],
['Which vitamins are fat soluble?',['a d e k','A, D, E, K','vitamins a d e and k'],['a d e','b and c','vitamins']],
['Which vitamin is needed to form the visual pigment rhodopsin?',['a','vitamin a','A'],['vitamin d','vitamin','vitamin c']],
['What are the six classes of nutrients?',['carbs... carbohydrates lipids proteins vitamins minerals water','protein, lipid, carbohydrate, vitamins, minerals, water'],['proteins and water','vitamins minerals']],
['Straw man',['distorting an opponents view into a weaker one and attacking it','distort opponents view to a weaker one then attack'],["attacking the opponent's character",'view']],
['Sound argument',['valid argument with true premises','valid argument whose premises are true'],['valid argument with false premises','invalid argument with true premises','argument']],
['Cultural lag',['nonmaterial culture adjusts slower than technology','non material culture changes more slowly than technology'],['technology adjusts more slowly than nonmaterial culture','culture']],
['Groupthink',['pressure to agree makes group skip critical evaluation','pressure for agreement, group skips evaluation'],['group skips agreement','group']],
['to open',['abrir'],['abro','cerrar']],
['Yo form of ir',['voy'],['va','vas','ir']],
['Checks and balances',['each branch can limit the other two','branches limit the other two'],['one branch limits none','branch']],
['Electoral College',['538 electors who choose the president','the 538 electors that formally choose president'],['435 electors who choose the president','president']],
['Vertical integration',['one company controls every stage from raw materials to sales','company controlling every stage, raw materials to sales'],['company buying its competitors','company']],
['Which 1863 battle ended Lee\'s second invasion of the North?',['gettysberg','gettysburg'],['antietam','battle']],
['Feudalism',['land grants in exchange for loyalty and military service','land exchanged for loyalty and military service'],['money exchanged for goods','land']],
['Augustus',['first roman emperor',"rome's first emperor",'first emperor of rome who began long peace'],["rome's last emperor",'emperor']],
['Osmosis',[],[]],
];
const LATER = [
["Vomer",["bone that divides the nose","unpaired bone at the back of the nose wall"],["cheekbone","paired bones of the nose bridge"]],
["Hellenistic",["mix of greek and near eastern culture after alexander","blended greek and near eastern culture"],["culture of classical athens before alexander","roman culture"]],
["What does a Type I survivorship curve show?",["most survive until old age","most individuals live to old age"],["most die young","constant death rate at every age"]],
["In OCD, how do obsessions differ from compulsions?",["obsessions are thoughts, compulsions are repeated acts","obsessions are intrusive thoughts and compulsions are acts to reduce distress"],["compulsions are thoughts, obsessions are acts","they are the same","obsessions"]],
["Tenochtitlan",["aztec capital","the aztec capital on an island in a lake"],["inca capital","maya city in the jungle"]],
["Plato's theory of Forms",["things are imperfect copies of eternal ideals","changing things are copies of unchanging ideals"],["ideals are copies of changing things","only the physical world is real"]],
["Corpus callosum",["fibers that connect the left and right hemispheres","bundle of fibers that lets the hemispheres share information"],["controls balance","fibers that connect the brain to the spinal cord","left hemisphere"]],
["Fomite",["object that can carry a pathogen","nonliving object that carries germs","a nonliving thing that carries a pathogen"],["living thing that carries a pathogen","insect that spreads disease"]],
["Which Piaget stage is marked by egocentrism and pretend play?",["preoperational","preoperational stage","pre operational"],["concrete operational","sensorimotor","operational"]],
["Where were the first shots of the Civil War fired?",["fort sumter","ft sumter south carolina","fort sumpter"],["gettysburg","south carolina","virginia","bull run"]],
["Slippery slope fallacy",["saying one step leads to a chain of bad results","claiming one step will lead to bad results without support"],["attacking the person","one step leads to good results"]],
["Extreme Value Theorem",["continuous function on a closed interval has a max and min","a continuous function on a closed interval has a maximum and a minimum"],["continuous function on an open interval has a maximum and minimum","a function takes every value between two points"]],
["Common Sense (1776)",["thomas paines pamphlet for independence","pamphlet arguing for independence from britain"],["pamphlet arguing for loyalty to britain","jeffersons declaration","pamphlet"]],
["Structural unemployment",["mismatch between workers skills and jobs","joblessness because workers skills dont match the jobs"],["joblessness from a recession","people between jobs"]],
["A food has 10 g carbohydrate, 5 g protein and 2 g fat. About how many kilocalories is that?",["78","78 kcal"],["87","68","40"]],
["Abbasid Caliphate",["dynasty in baghdad known for golden age","dynasty that ruled from baghdad"],["dynasty that ruled from damascus","ottoman empire"]],
["What does a fever do for defense?",["slows pathogens and speeds immune response","slows some pathogens"],["speeds up pathogens","slows immune responses"]],
["Which types of unemployment make up the natural rate?",["frictional and structural","structural and frictional"],["cyclical","frictional and cyclical","structural"]],
["Foil",["character who contrasts with another","character whose contrast highlights another characters traits"],["main character","character who opposes the hero"]],
["Which autoimmune disease destroys myelin in the brain and spinal cord?",["multiple sclerosis","ms"],["als","lupus","sclerosis of the liver"]],
["Which people spread an early alphabet around the Mediterranean?",["phoenicians","the phonecians","phoenician"],["greeks","romans","persians"]],
["Why are food chains usually short?",["energy is lost at each step","energy is lost as heat at each level"],["energy is gained at each step","there are not enough animals"]],
["Alliteration",["repeating the first consonant sound","repetition of consonant sounds at the start of words","repeated initial consonant sounds"],["repetition of vowel sounds","repetition of final consonant sounds","words that rhyme"]],
["Appellate jurisdiction",["power to review a lower courts decision","reviewing decisions of lower courts"],["power to hear a case first","power to review a higher courts decision"]],
["Onomatopoeia",["word that sounds like what it means","word that imitates a sound","word that imitates the sound it names"],["word that rhymes","word with the opposite meaning"]],
["TATA box",["sequence in promoters","short sequence of a and t in promoters"],["sequence in introns","g and c rich sequence in promoters","short g and c rich sequence found in promoters"]],
["Which vessels carry oxygen-rich blood from the lungs to the left atrium?",["pulmonary veins","pulmonary vein"],["pulmonary arteries","pulmonary","vena cava"]],
["What did the United States gain from Spain after the 1898 war?",["puerto rico guam and the philippines","philippines, guam, puerto rico"],["cuba","florida","puerto rico"]],
["How does a budget deficit differ from government debt?",["deficit is one years shortfall, debt is the total owed","deficit is one period, debt is the accumulated amount"],["debt is one periods shortfall, deficit is the accumulated amount","they are the same"]],
["First-person narrator",["narrator who is in the story and says i","teller who is in the story"],["narrator outside the story","teller who knows everyones thoughts"]],
["What conflict does Erikson place in adolescence?",["identity vs role confusion","identity versus confusion"],["trust vs mistrust","intimacy vs isolation","conflict"]],
["Missense mutation",["base change that swaps one amino acid for another","changes one amino acid to another","mutation that changes an amino acid"],["base change that makes a stop codon","base change that does not change the amino acid"]],
["About how long does a red blood cell circulate?",["120 days","about 120 days"],["12 days","120 hours","a week"]],
["Appendicular skeleton",["bones of the limbs and girdles","the limbs and the girdles that attach them"],["skull, spine and ribs","bones of the trunk"]],
["Magnesium",["mineral cofactor for enzymes","mineral found in nuts and seeds that helps enzymes"],["mineral that carries oxygen in blood","vitamin found in citrus"]],
["Prion",["misfolded protein that makes others misfold","misfolded protein"],["virus with rna","protein with nucleic acid that folds normally"]],
["Demand, in marketing terms",["wants that buyers can pay for","wants people are willing and able to pay for"],["things buyers want but cannot pay for","how much sellers offer"]],
["Frictional unemployment",["people between jobs","short term unemployment while searching for a job"],["long term joblessness from a skills mismatch","joblessness from a recession"]],
["Intermediate filaments",["ropelike fibers that resist tension","cytoskeleton fibers like keratin that anchor the nucleus"],["hollow tubes that move chromosomes","thin fibers made of actin"]],
["Lattice energy, as the energy to break the solid apart",["energy to separate a mole of ionic solid into gas ions","energy needed to separate an ionic solid into gaseous ions"],["energy released when gaseous ions form a solid","energy to remove an electron"]],
["Which part of the Compromise of 1850 most angered Northerners?",["fugitive slave act","the fugitive slave law"],["california becoming a free state","popular sovereignty"]],
["What does continue do?",["goes to the next iteration of the loop","skips to the next iteration"],["exits the loop","goes to the previous iteration","ends the program"]],
["Which photosystem acts first in linear electron flow?",["photosystem 2","photosystem ii"],["photosystem i","photosystem 1","photosystem"]],
["Oxymoron",["two contradictory words next to each other","two contradictory terms side by side"],["two words that rhyme","an exaggeration"]],
["Slant rhyme",["near rhyme where sounds partly match","a near rhyme"],["perfect rhyme where sounds match exactly","rhyme inside a line"]],
["Law of supply",["when price goes up sellers offer more","as price increases quantity supplied increases"],["when price goes up sellers offer less","when price goes up buyers buy less"]],
["Why was the American victory at Saratoga (1777) a turning point?",["it got france to join the war","convinced france to become an ally","france entered the war"],["it ended the war","spain left the war","it persuaded britain to surrender"]],
["Episodic memory",["memory of events in your life","memory for personal events"],["memory for facts","memory for skills"]],
["What does the spindle checkpoint prevent?",["anaphase starting before chromosomes are attached","starting anaphase before every chromosome is attached to the spindle"],["dna copying twice","anaphase starting after chromosomes are attached"]],
["Under which Chinese dynasty did a government first issue paper money?",["song","song dynasty"],["ming dynasty","han","the dynasty"]],
["How do DNA comparisons indicate relatedness?",["more similar dna means more recent common ancestor","species with a recent common ancestor share similar sequences"],["species with a recent common ancestor share less similar sequences","bigger genomes are more related"]],
["What do the chordae tendineae do?",["anchor the av valves so they dont flip back","hold valve flaps so they dont flip into the atria"],["open the semilunar valves","make the heart beat"]],
["Supply rises, demand stays the same. What happens at equilibrium?",["price falls and quantity rises","price goes down, quantity goes up"],["price rises and quantity falls","price rises and quantity rises","both fall"]],
["Which muscle is the main extensor of the elbow?",["triceps","triceps brachii"],["biceps","biceps brachii","brachii"]],
["Why does glucose appear in the urine when blood glucose is very high?",["kidney transporters are saturated","the transporters are saturated and cant reabsorb it all"],["the kidney makes glucose","transporters reabsorb all of it"]],
["Capsid",["protein shell around a virus","protein shell that surrounds the viral genome"],["lipid shell around a virus","viral dna"]],
["Which brain part coordinates balance and fine-tunes movement?",["cerebellum","the cerebelum"],["cerebrum","brain stem","brain"]],
["What can be used as a dictionary key?",["hashable object","anything hashable","a hashable object like a string"],["a list","any mutable object","unhashable object"]],
["Systole",["when the heart contracts","phase when a chamber contracts"],["when the heart relaxes","phase when a chamber fills"]],
];

function rates(rows) {
  const out = { refused: [], good: 0, accepted: [], bad: 0 };
  for (const [front, good, bad] of rows) {
    const c = byFront.get(front); assert.ok(c, `no such card: ${front}`);
    for (const t of good) { out.good++; if (!ok(c, t)) out.refused.push(`${front} <= ${t}`); }
    for (const t of bad) { out.bad++; if (ok(c, t)) out.accepted.push(`${front} <= ${t}`); }
  }
  return out;
}

test('close answers pass and wrong ones do not, on real cards', { skip }, (t) => {
  for (const [name, rows, most] of [['tuned on', TUNED, 0.05], ['written later', LATER, 0.32]]) {
    const r = rates(rows);
    t.diagnostic(`${name}: ${rows.length} cards, honest answers refused ${r.refused.length} of ${r.good}, wrong answers accepted ${r.accepted.length} of ${r.bad}`);
    assert.deepEqual(r.accepted, []);
    assert.ok(r.refused.length / r.good <= most, r.refused.join('\n'));
  }
});

// Short definitions as students write them, answered the way people talk. This is what enter takes: ok or near.
const TALK_OTHERS = ['Holds the DNA',"Makes most of the cell's ATP",'Breaks down waste in the cell','Ended World War I and blamed Germany for it','Packages proteins for export','Carries oxygen in the blood','Heart rate below 60 beats per minute','Total value of goods made in a country','A market with one seller','Sugar made by plants in sunlight'];
const TALK = [
['Builds proteins from mRNA','ribosome',['makes proteins','builds protein','protein synthesis from mrna'],['breaks down proteins','makes mrna','proteins','makes dna from mrna']],
['Water moving across a membrane from low to high solute','osmosis',['water moves through a membrane','water going across a membrane','movement of water across membrane'],['salt moving across a membrane','water','water moving across a membrane from high to low solute']],
['Ended World War I and blamed Germany for it','Treaty of Versailles',['ended ww1 and blamed germany','treaty that ended world war 1 and blamed germany'],['started ww1','ended ww2','ended ww2 and blamed germany']],
['Carries oxygen in the blood','hemoglobin',['carries oxygen','transports oxygen','moves oxygen in blood'],['carries carbon dioxide','blood','carries blood']],
['Breaks down waste in the cell','lysosome',['breaks down waste','digests waste'],['makes waste','breaks down proteins','waste']],
['A market with one seller','monopoly',['one seller','only one seller in the market'],['a market with many sellers','one buyer','market']],
['Converts glucose to pyruvate in the cytoplasm','glycolysis',['turns glucose into pyruvate','glucose to pyruvate','breaks glucose into pyruvate'],['pyruvate to glucose','glucose','converts pyruvate to glucose']],
['Moves blood from the heart to the body','systemic circuit',['moves blood to the body','carries blood from heart to body'],['moves blood to the heart','moves blood from the body to the heart','blood']],
['Speech that is protected by the First Amendment','political speech',['speech protected by first amendment'],['speech not protected by the first amendment','speech']],
['Paying workers less during a recession','wage cuts',['paying workers less'],['paying workers more','workers']],
['A plant that lives for more than two years','perennial',['plant that lives more than 2 years','lives over two years'],['plant that lives less than two years','a plant']],
['Memory for how to do things','procedural memory',['how to do things'],['memory for facts','memory']],
['Learning by watching others','observational learning',['watching others','learning from watching people'],['learning by doing','learning']],
['Gap between two neurons','synapse',['space between neurons','gap between neurons'],['a neuron','gap']],
['Fear of open spaces','agoraphobia',['scared of open spaces','fear of open places'],['fear of closed spaces','fear','fear of spiders']],
['Percent of the labor force without a job','unemployment rate',['percent of people without jobs','percent of labor force with no job'],['percent of the labor force with a job','a job']],
['Protects the brain and spinal cord','central meninges',['protects the brain','covers brain and spinal cord','protects brain and spine'],['protects the heart','brain']],
['The study of how people make choices with limited resources','economics',['how people make choices with limited resources','study of choices with scarce resources','study of how people use limited resources'],['the study of living things','the study of money','resources']],
['Smallest unit of life','cell',['the smallest living unit','smallest unit of living things','basic unit of life'],['largest unit of life','smallest unit of matter','life']],
['Tax on imported goods','tariff',['tax on imports','import tax','tax on goods from other countries'],['tax on exports','tax','ban on imports']],
['Filters blood and makes urine','kidney',['filters blood','cleans the blood and makes pee','makes urine'],['pumps blood','makes blood','blood']],
['Belief that your own culture is better than others','ethnocentrism',['thinking your culture is better','believing your own culture is best'],['belief that all cultures are equal','belief that other cultures are better than your own','culture']],
['Change in allele frequencies due to chance','genetic drift',['random change in allele frequency','allele frequencies changing by chance'],['change in allele frequencies due to selection','chance']],
['Object at rest stays at rest unless a force acts on it',"Newton's first law",['objects at rest stay at rest unless acted on by a force','an object at rest stays at rest'],['force equals mass times acceleration','object at rest moves','every action has an equal and opposite reaction']],
['Rise in the general level of prices over time','inflation',['prices going up over time','general rise in prices','rising prices'],['prices falling over time','prices','fall in the level of prices']],
['Wrote the Declaration of Independence','Thomas Jefferson',['wrote declaration of independence','author of the declaration of independence','wrote the declaration'],['signed the constitution','wrote the constitution','declaration']],
['Drug that slows down the nervous system','depressant',['slows down the nervous system','drug that slows the nervous system','slows the brain'],['drug that speeds up the nervous system','drug','nervous system']],
['Two atoms sharing electrons','covalent bond',['atoms share electrons','sharing electrons','electrons are shared between atoms'],['one atom gives electrons to another','electrons','transfer of electrons']],
['Government run by religious leaders','theocracy',['ruled by religious leaders','religious government','government led by priests'],['government run by the people','government','government run by the military']],
['Remembering things that happened to you','episodic memory',['memory of things that happened to you','remembering your own experiences'],['remembering facts','remembering']],
['Bone cell that builds new bone','osteoblast',['builds bone','cell that makes new bone','makes bone'],['cell that breaks down bone','bone','bone cell']],
['Money left after costs are paid','profit',['money left after costs','what is left after paying costs','revenue minus costs'],['money before costs','costs','money owed']],
];
test('on enter, a shorter answer in other words mostly passes, and a wrong one mostly does not', (t) => {
  const pass = (text, back, ask) => { const r = close(text, back, TALK_OTHERS.filter((x) => x !== back), ask); return r.ok || r.near; };
  const count = (k) => TALK.flatMap((r) => r[k].map((x) => [x, pass(x, r[0], r[1])])), fair = count(2), wrong = count(3);
  const refused = fair.filter((x) => !x[1]).length, accepted = wrong.filter((x) => x[1]).length;
  t.diagnostic(`talk: honest answers refused ${refused} of ${fair.length}, wrong answers accepted ${accepted} of ${wrong.length}`);
  assert.ok(refused <= 18 && accepted <= 3);
});

test('the card typed out always passes, in any case and without its full stop', { skip }, () => {
  for (const c of cards) { if (!close.can(c.back)) continue; assert.ok(ok(c, c.back), c.back); assert.ok(ok(c, c.back.toUpperCase()) || /[a-z]/.test(c.back) && /\b[a-z]\b/i.test(c.back), c.back); }
});

test('junk is not an answer', { skip }, (t) => {
  let seed = 7; const rnd = (n) => (seed = seed * 16807 % 2147483647) % n;
  const words = [...new Set(cards.flatMap((c) => plain(c.back).split(' ')))].filter((w) => w.length > 3);
  const said = { letters: 0, word: 0, three: 0, question: 0, other: 0 }; let tries = 0, others = 0;
  const wrong = [];
  for (const c of cards.filter((_, i) => i % 3 === 0)) {
    const own = new Set(plain(c.back).split(' ')), any = () => { let w; do w = words[rnd(words.length)]; while (own.has(w)); return w; };
    tries++;
    if (ok(c, Array.from({ length: 3 + rnd(9) }, () => 'abcdefghijklmnopqrstuvwxyz'[rnd(26)]).join(''))) said.letters++;
    const w = any(); if (ok(c, w)) { said.word++; wrong.push(`${c.back} <= ${w}`); }
    const three = [any(), any(), any()].join(' '); if (ok(c, three)) { said.three++; wrong.push(`${c.back} <= ${three}`); }
    if (plain(c.front) !== plain(c.back) && ok(c, c.front)) { said.question++; wrong.push(`${c.back} <= ${c.front}`); }
    for (let k = 0; k < 4; k++) { others++; const o = c.others[rnd(c.others.length)]; if (ok(c, o)) { said.other++; wrong.push(`${c.back} <= ${o}`); } }
  }
  t.diagnostic(`${tries} cards: random letters ${said.letters}, one unrelated word ${said.word}, three ${said.three}, the question ${said.question}, another card's answer ${said.other} of ${others}`);
  assert.equal(said.letters, 0);
  assert.equal(said.question, 0);
  // A handful in thousands are true answers: "they fall" for "it falls".
  assert.ok(said.word + said.three <= 2 && said.other <= 4, wrong.join('\n'));
});

test('one word typed on every card only scores where it is the answer', { skip }, () => {
  for (const w of ['the', 'thing', 'cell', 'process', 'energy', 'people', 'protein', 'theory', 'because', 'yes']) {
    const hit = cards.filter((c) => ok(c, w));
    assert.ok(hit.length <= 3 && hit.every((c) => plain(c.back).includes(w)), `${w}: ${hit.map((c) => c.back).join(' | ')}`);
  }
});

test('opposites, numbers and "not" are never forgiven', () => {
  const no = (text, answer, others = [], ask = '') => assert.equal(close(text, answer, others, ask).ok, false, `${answer} <= ${text}`);
  const yes = (text, answer, others = [], ask = '') => assert.equal(close(text, answer, others, ask).ok, true, `${answer} <= ${text}`);
  no('it decreases', 'It increases'); yes('it goes up', 'It increases');
  no('hypotonic', 'hypertonic'); no('hypoglycemia', 'hyperglycemia'); no('mitosis', 'meiosis');
  no('1866', '1865'); no('about 90 days', 'About 120 days'); yes('120 days', 'About 120 days');
  no('it can change', 'It cannot change'); no('it does not grow', 'It grows');
  no('vitamin c', 'Vitamin D'); no('vitamin', 'Vitamin D'); no('photosystem i', 'Photosystem II'); yes('photosystem 2', 'Photosystem II');
  no('assets = liabilities - equity', 'Assets = Liabilities + Equity');
  // A longer word forgives more slips, a short one none.
  no('cot', 'cat'); no('lever', 'liver', ['lever']); yes('mitocondria', 'mitochondria'); yes('photosinthesis', 'Photosynthesis');
  // Text that fits another card as well is wrong here.
  no('moving across a membrane', 'Water moving across a membrane', ['Ions moving across a membrane']);
});

test('the words found so far are the ones typed, and nothing more', () => {
  const r = close('water moves', 'Water moving across a membrane toward the side with more dissolved solute', [], 'Osmosis');
  assert.equal(r.ok, false);
  assert.deepEqual(r.got, [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

// A stand-in page: only what the game touches.
function stage(deck, { still = false, order } = {}) {
  const listeners = new Map(), frames = [], log = [], said = [];
  const target = () => { const on = {}; return { on, addEventListener: (k, f) => (on[k] ||= []).push(f), removeEventListener: (k, f) => { on[k] = (on[k] || []).filter((x) => x !== f); }, fire(k, e = {}) { for (const f of (on[k] || []).slice()) f(e); } }; };
  class El {
    constructor(tag) { Object.assign(this, target()); this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this.hidden = false; this.value = ''; this._text = ''; this.scrollTop = 0; this.style = { setProperty() {} };
      this.classList = { add: (c) => { if (!this.has(c)) this.className = `${this.className} ${c}`.trim(); }, remove: (c) => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); }, toggle: (c, on) => this.classList[on ? 'add' : 'remove'](c) }; }
    has(c) { return this.className.split(' ').includes(c); }
    append(...x) { for (const e of x) { if (e instanceof El) { e.remove(); e.parentElement = this; } this.children.push(e); } }
    remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); this.parentElement = null; }
    get firstChild() { return this.children[0]; }
    get textContent() { return this._text + this.children.map((x) => x instanceof El ? x.textContent : x).join(''); } set textContent(t) { this._text = t; this.children = []; }
    setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; }
    contains(e) { for (; e; e = e.parentElement) if (e === this) return true; return false; }
    all() { return this.children.filter((x) => x instanceof El).flatMap((x) => [x, ...x.all()]); }
    find(c) { return this.all().find((x) => x.has(c)); }
    focus() { document.activeElement = this; } select() {} setSelectionRange() {}
    getBoundingClientRect() { return { top: 80 }; } getClientRects() { return [1]; }
    get offsetHeight() { return this.has('fa-card') ? 120 : 60; } get offsetTop() { return 0; }
    get clientHeight() { return this.has('fa-stage') ? 500 : 60; } get clientWidth() { return 340; } get scrollWidth() { return 340; } get scrollHeight() { return 60; }
  }
  const win = Object.assign(target(), { innerHeight: 800, scrollY: 0, visualViewport: Object.assign(target(), { height: 800, scale: 1, offsetTop: 0 }), scrollTo() {} });
  const document = Object.assign(target(), { hidden: false, dialog: null, createElement: (t) => new El(t), querySelector: () => document.dialog, documentElement: new El('html'), body: new El('body') });
  document.activeElement = document.body;
  const GAMES = {}; let id = 0;
  new Function('GAMES', 'document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame', FALL_JS)(GAMES, document, win, (f) => { frames.push([++id, f]); return id; }, (k) => { const i = frames.findIndex((x) => x[0] === k); if (i >= 0) frames.splice(i, 1); });
  const box = new El('div'); document.body.append(box); const rootEl = new El('div'); box.append(rootEl);
  const g = { still, round: () => order || deck.map((_, i) => i), ask: (n) => deck[n][0], answer: (n) => deck[n][1], askH: () => '', answerH: () => '', math: (n) => /[$]/.test(deck[n][1]), put: (e, t) => { e.append(String(t)); },
    others: (n) => deck.filter((_, i) => i !== n).map((c) => c[1]), choices: (n) => [n, ...deck.map((_, i) => i).filter((i) => i !== n)].slice(0, 4), say: (t) => said.push(t), right: (n, how) => log.push(['right', n, how]), miss: (n) => log.push(['miss', n]), end: (r) => log.push(['end', r]) };
  let now = 0; const run = (secs) => { for (let i = 0; i < secs * 20; i++) { now += 50; for (const [, f] of frames.splice(0)) f(now); } };
  const s = { GAMES, document, win, root: rootEl, log, said, frames, run, card: () => rootEl.find('fa-card'), input: () => rootEl.all().find((x) => x.tagName === 'INPUT'), form: () => rootEl.find('fa-form'), opts: () => rootEl.find('fa-opts').children, q: () => rootEl.find('fa-q').textContent,
    type(t) { s.input().value = t; s.input().fire('input'); }, enter() { s.form().fire('submit', { preventDefault() {} }); }, key(k) { document.fire('keydown', { key: k, target: s.input(), preventDefault() {} }); }, start: () => GAMES.fall.start(rootEl, g) };
  return s;
}
const DECK = [['osmosis', 'Water moving across a membrane'], ['the powerhouse', 'mitochondria'], ['quadratic', '$x^2$'], ['a long one', `${'word '.repeat(30)}end`]];

test('typing close enough snaps to the exact words without enter, after a pause', () => {
  const s = stage(DECK, { order: [0, 1] }); s.start(); s.run(0.2);
  s.type('water mov'); s.run(0.2);
  assert.deepEqual(s.log, [], 'not in the middle of a word');
  const words = () => s.root.find('fa-a').children.filter((x) => x.tagName === 'B').map((x) => x.className);
  s.type('water'); s.run(0.6);
  assert.deepEqual(words(), ['fa-got', '', '', '', '']);
  assert.equal(s.root.find('fa-a').attrs['aria-hidden'], 'true', 'the answer is not read out early');
  s.type('water moves across membranes'); s.run(0.6);
  assert.deepEqual(s.log, [['right', 0, 'typed']]);
  assert.equal(s.input().value, 'Water moving across a membrane');
  assert.ok(words().every((c) => c === 'fa-got')); assert.ok(s.card().has('fa-ok'));
  assert.equal(s.root.find('fa-a').attrs['aria-hidden'], undefined);
  // Letters still being typed as it snaps change nothing.
  s.type('Water moving across a membranes'); assert.equal(s.input().value, 'Water moving across a membrane'); assert.equal(s.q(), 'osmosis');
  s.run(3); assert.equal(s.q(), 'the powerhouse'); assert.equal(s.input().value, '');
});

test('a wrong enter shakes and the card keeps falling, a landing shows the answer and the card comes back', () => {
  const s = stage(DECK, { order: [1, 0] }); s.start(); s.run(0.2);
  s.type('nucleus'); s.enter(); assert.ok(s.form().has('fa-shake')); assert.deepEqual(s.log, []);
  s.type(''); s.run(60);
  assert.deepEqual(s.log[0], ['miss', 1]);
  const t = stage(DECK, { order: [1, 0] }); t.start(); t.run(0.2);
  t.form().children[2].fire('click'); t.run(0.6);
  assert.deepEqual(t.log, [['miss', 1]], 'show me drops the card at once'); assert.ok(t.card().has('fa-no')); assert.match(t.said.at(-1), /mitochondria/);
  t.run(0.7); t.key('a'); assert.equal(t.q(), 'osmosis'); assert.equal(t.root.find('fa-pile').children.length, 1);
  t.type('water moves across a membrane'); t.enter(); t.run(4);
  assert.equal(t.q(), 'the powerhouse'); t.type('mitochondria'); t.enter(); assert.equal(t.root.find('fa-pile').children.length, 0); t.run(2);
  assert.deepEqual(t.log.at(-1), ['end', { first: 1, total: 2, missed: [1] }]);
  assert.equal(t.root.children.length, 0); assert.equal(t.frames.length, 0);
});

test('a refused answer can be claimed before the next card, and counts as a miss if it is not', () => {
  const play = () => { const s = stage(DECK, { order: [1, 0] }); s.start(); s.run(0.2); s.type('the power plant'); s.enter(); s.form().children[2].fire('click'); s.run(1); return s; };
  const mine = (s) => s.form().children[1];
  const s = play(); assert.ok(s.card().has('fa-no')); assert.deepEqual(s.log, [], 'nothing is counted yet'); assert.equal(mine(s).hidden, false);
  mine(s).fire('click', { stopPropagation() {} }); assert.deepEqual(s.log, [['right', 1, 'typed']]); assert.equal(s.q(), 'osmosis'); assert.equal(mine(s).hidden, true); assert.equal(s.root.find('fa-pile').children.length, 0);
  s.type('water moves across a membrane'); s.run(4); assert.deepEqual(s.log.at(-1), ['end', { first: 2, total: 2, missed: [] }]);
  const t = play(); t.run(10); assert.deepEqual(t.log, [['miss', 1]]); assert.equal(t.q(), 'osmosis'); assert.equal(mine(t).hidden, true);
  const u = play(); u.GAMES.fall.stop(); u.GAMES.fall.stop(); assert.deepEqual(u.log, [['miss', 1]], 'closing the game keeps the miss');
});

test('a shorter right answer waits for enter, or for the card to land', () => {
  const deck = [['kidney', 'Filters blood and makes urine'], ['osmosis', 'Water moving across a membrane']], play = () => { const s = stage(deck, { order: [0] }); s.start(); s.run(0.2); s.type('makes urine'); s.run(1); return s; };
  const s = play(); assert.deepEqual(s.log, [], 'not while there may be more to come'); s.enter(); assert.deepEqual(s.log, [['right', 0, 'typed']]); assert.equal(s.input().value, 'Filters blood and makes urine');
  const t = play(); t.run(60); assert.deepEqual(t.log[0], ['right', 0, 'typed']);
});

test('formulas and long answers are taps, and a number key picks', () => {
  const s = stage(DECK, { order: [2, 3] }); s.start(); s.run(0.2);
  assert.equal(s.form().hidden, true); assert.equal(s.opts().length, 4);
  s.document.fire('keydown', { key: '1', target: s.document.body, preventDefault() {} });
  assert.deepEqual(s.log, [['right', 2, 'tapped']]); s.run(2);
  assert.equal(s.q(), 'a long one'); s.opts()[1].fire('click'); assert.deepEqual(s.log.at(-1), ['miss', 3]);
  s.run(3); assert.equal(s.q(), 'a long one'); assert.ok(s.card().has('fa-no'), 'a long answer stays up longer');
});

test('there is time to type a long answer slowly, and typing slows the fall', () => {
  const long = 'Keeps the cell membrane fluid when it is cold and stops it from getting too loose when hot';
  const s = stage([['cholesterol', long], ['b', 'bee'], ['c', 'sea']]); s.start(); s.run(long.length / 2.2);
  assert.deepEqual(s.log, []);
  const land = (typing) => { const x = stage(DECK, { order: [1] }); x.start(); let t = 0; while (!x.log.length && t < 200) { if (typing) x.type('zz'); x.run(0.5); t += 0.5; } return t; };
  assert.ok(land(true) > land(false) * 1.8);
});

test('a hidden tab and an open dialog hold the card', () => {
  const s = stage(DECK, { order: [1] }); s.start(); s.run(0.2);
  s.document.hidden = true; s.run(200); s.document.hidden = false; s.document.dialog = {}; s.run(200); assert.deepEqual(s.log, []);
  s.document.dialog = null; s.run(60); assert.deepEqual(s.log[0], ['miss', 1]);
});

test('with reduced motion the card stays put and a bar shows the time', () => {
  const s = stage(DECK, { order: [1], still: true }); s.start(); s.run(1); const at = s.card().style.transform;
  s.run(5); assert.equal(s.card().style.transform, at); assert.equal(s.root.find('fa-time').hidden, false); assert.match(s.root.find('fa-time').style.transform, /scaleX\(0\.\d+\)/);
});

test('stop ends every timer and listener, and may be called twice', () => {
  const s = stage(DECK); s.start(); s.run(1); s.GAMES.fall.stop(); s.GAMES.fall.stop();
  assert.equal(s.frames.length, 0);
  for (const t of [s.document, s.win, s.win.visualViewport, s.root]) assert.equal(Object.values(t.on).flat().length, 0);
  assert.equal(s.document.documentElement.className, '');
  s.start(); s.start(); assert.equal(s.frames.length, 1);
});

test('the game keeps to its own names and survives the build', async () => {
  for (const [, c] of FALL_CSS.replace(/\{[^{}]*\}/g, '{}').matchAll(/\.([a-z][\w-]*)/gi)) assert.match(c, /^fa-/);
  const src = readFileSync(new URL('../src/game-fall.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /[\u2013\u2014]/); assert.doesNotMatch(FALL_JS + FALL_CSS, /<\/script/i);
  const out = await esbuild.build({ entryPoints: [fileURLToPath(new URL('../src/game-fall.js', import.meta.url))], bundle: true, format: 'esm', keepNames: true, minify: true, write: false });
  const built = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`);
  assert.equal(built.FALL_JS, FALL_JS);
});
