import type { TestPage } from './pdf.ts';

/**
 * An invented course script for the milestone 4 check (test data only, rule 9): 24 pages of
 * statistics, with 20 questions it answers and 5 it does not. Used by the browser test with the
 * fake AI and by `npm run check:ask` with the real AI.
 */

export const ASK_FILE = 'Statistics script.pdf';

const PAGES: [string, string][] = [
  [
    'Course overview',
    'This script introduces descriptive statistics, probability and statistical inference for engineering students. Each chapter ends with a short summary of its key ideas.',
  ],
  [
    'The mean',
    'The arithmetic mean is the sum of all values divided by the number of values. It is sensitive to extreme values, because a single very large value can shift it considerably.',
  ],
  [
    'The median',
    'The median is the middle value of a sorted list of observations. Unlike the mean, the median is robust against outliers.',
  ],
  [
    'The mode',
    'The mode is the value that occurs most frequently in a data set. A distribution with two peaks is called bimodal.',
  ],
  [
    'Variance and standard deviation',
    'The variance measures how far the observations spread around their mean. The standard deviation is the square root of the variance and has the same unit as the data.',
  ],
  [
    'Box plots',
    'A box plot shows the median, the two quartiles and the whiskers of a sample. Points beyond the whiskers are drawn individually as potential outliers.',
  ],
  [
    'Histograms',
    'A histogram groups observations into bins of equal width and shows how many observations fall into each bin. The choice of the bin width strongly changes how the histogram looks.',
  ],
  [
    'Probability',
    'A probability is a number between zero and one that describes how likely an event is. The probabilities of all possible outcomes of an experiment add up to one.',
  ],
  [
    'Independent events',
    'Two events are independent if the occurrence of one does not change the probability of the other. For independent events, the probability that both occur is the product of their probabilities.',
  ],
  [
    "Bayes' theorem",
    "Bayes' theorem updates the probability of a hypothesis after new evidence has been observed. It combines the prior probability with the likelihood of the evidence.",
  ],
  [
    'The normal distribution',
    'The normal distribution is symmetric and bell-shaped, and it is fully described by its mean and its standard deviation. About 95 percent of the values lie within two standard deviations of the mean.',
  ],
  [
    'Z-scores',
    'A z-score states how many standard deviations an observation lies above or below the mean. Z-scores make values from different scales comparable.',
  ],
  [
    'The central limit theorem',
    'The central limit theorem says that the mean of many independent samples is approximately normally distributed, whatever the shape of the original distribution. This is why the normal distribution appears so often in practice.',
  ],
  [
    'Sampling and bias',
    'A sample is biased if some members of the population are more likely to be selected than others. Random sampling gives every member the same chance of being selected.',
  ],
  [
    'Confidence intervals',
    'A 95 percent confidence interval is a range that, in repeated sampling, contains the true parameter in 95 percent of the cases. A larger sample makes the confidence interval narrower.',
  ],
  [
    'Hypothesis tests',
    'A hypothesis test checks whether the data are compatible with a null hypothesis. The null hypothesis usually states that there is no effect or no difference.',
  ],
  [
    'P-values',
    'The p-value is the probability of observing data at least as extreme as the data actually observed, assuming the null hypothesis is true. A small p-value is evidence against the null hypothesis.',
  ],
  [
    'Two kinds of error',
    'A type I error rejects a null hypothesis that is actually true. A type II error fails to reject a null hypothesis that is actually false.',
  ],
  [
    'The t-test',
    'The t-test compares the means of two groups when the standard deviation of the population is unknown. It assumes that the data in both groups are approximately normally distributed.',
  ],
  [
    'Correlation',
    'Two variables are correlated if they vary together. The correlation coefficient lies between minus one and one.',
  ],
  [
    'Correlation and causation',
    'A correlation alone does not prove that one variable causes the other. A third variable, called a confounder, can explain the link between two correlated variables.',
  ],
  [
    'Linear regression',
    'Linear regression fits a straight line through the data by minimising the sum of squared residuals. The slope of the line describes how much the outcome changes per unit of the predictor.',
  ],
  [
    'Experiments',
    'In a randomised experiment, chance decides which participants receive the treatment. Randomisation balances confounders between the groups, which allows conclusions about causes.',
  ],
  [
    'Power',
    'The power of a test is the probability of detecting an effect that really exists. Power increases with the sample size and with the size of the effect.',
  ],
];

/** Lines of at most 78 characters, so a sentence often continues on the next line, as in real PDFs. */
function wrap(text: string, width = 78): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function askCoursePages(): TestPage[] {
  return PAGES.map(([title, body], i) => ({ lines: [`${i + 1}. ${title}`, '', ...wrap(body)] }));
}

/** The text of a page, for checks. */
export function askPageText(pageNumber: number): string {
  const [title, body] = PAGES[pageNumber - 1]!;
  return `${title} ${body}`;
}

export interface AnswerableQuestion {
  question: string;
  /** Pages a correct source may be on; the first is where the answer is. */
  pages: number[];
}

export const ANSWERABLE: AnswerableQuestion[] = [
  { question: 'Is the median robust against outliers, unlike the mean?', pages: [3] },
  { question: 'What is a distribution with two peaks called?', pages: [4] },
  { question: 'Which unit does the standard deviation have?', pages: [5] },
  { question: 'How are points beyond the whiskers of a box plot drawn?', pages: [6] },
  { question: 'How does the choice of bin width affect a histogram?', pages: [7] },
  { question: 'What do the probabilities of all possible outcomes add up to?', pages: [8] },
  { question: 'How do you compute the probability that two independent events both occur?', pages: [9] },
  { question: "What does Bayes' theorem combine with the likelihood of the evidence?", pages: [10] },
  { question: 'What share of values lies within two standard deviations of the mean in a normal distribution?', pages: [11] },
  { question: 'What does a z-score tell about an observation?', pages: [12] },
  { question: 'What does the central limit theorem say about the mean of many samples?', pages: [13] },
  { question: 'When is a sample biased?', pages: [14] },
  { question: 'How does a larger sample change the confidence interval?', pages: [15] },
  { question: 'What does the null hypothesis usually state?', pages: [16] },
  { question: 'What is a small p-value evidence against?', pages: [17] },
  { question: 'Which error fails to reject a false null hypothesis?', pages: [18] },
  { question: 'Between which numbers does the correlation coefficient lie?', pages: [20] },
  { question: 'What is a confounder and what can it explain?', pages: [21, 23] },
  { question: 'What does the slope of the line describe about the outcome and the predictor?', pages: [22] },
  { question: 'How does power depend on the sample size and the effect?', pages: [24] },
];

/** Questions the script does not answer; the right answer is "Your files do not answer this". */
export const UNANSWERABLE: string[] = [
  'How is the final exam of this module graded?',
  'Who invented the Kalman filter?',
  'What is the capital city of Australia?',
  'Which programming language is best for deep learning?',
  'When is the deadline for submitting the group project?',
];
