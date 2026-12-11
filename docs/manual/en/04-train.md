# Training

In **Training** you build your own models from your own recordings. There are two paths: train a model from scratch or fine-tune an existing one. The steps match the orcAI commands you could run in a terminal.

The section is available when the project goal is "Model training" or "Full cycle". With the goal "Predictions", the **Training** item in the sidebar is visible but cannot be clicked. To open the section, change the project goal on the **Projects** page.

**Important.** Training takes a lot of time and disk space. The wizard shows an estimate of both before you start. You can minimize the window or hide it with ⌘W: training continues. Quitting the app completely (⌘Q) interrupts training.

## How training works

A model learns from examples. An example is a short piece of spectrogram (a snippet) together with your labels: which sounds it contains. The model receives the snippet, outputs a probability for each class at each moment in time, and compares it with your labels. The difference tells it how to change its weights. After many such steps the model begins to find the same sounds in recordings that have no labels.

Three practical conclusions follow:

- The model is only as good as the labels. If a recording has only some of the sounds of a class labeled, the model learns to treat the missing ones as background.
- The model recognizes only the classes it saw during training, under the recording conditions present in the data.
- A good score on the test set does not guarantee the same result on recordings from another place or made with other equipment.

## Basic concepts

| Term | Definition |
|------|------------|
| Annotation | Manual labeling of a recording: which sound is heard in which interval. The model learns from annotations |
| Class | The code of a sound in the model parameters and label files, for example `WHISTLE` or `BUZZ`. Do not confuse it with the type, which is the readable name in the detections table |
| Spectrogram | An image of sound: time runs horizontally, frequency vertically, brightness is the sound level. The model works with spectrograms, not with the waveform |
| Snippet | A piece of spectrogram of fixed duration (4 s by default). One snippet is one training example |
| Train / val / test sets | Three non-overlapping parts of the snippet set. The model learns from train. Val is used to follow training and pick the best model. Test is not used in training and gives the final score |
| Epoch | One pass over the training set |
| Batch | A group of snippets the model processes in one step |
| Probability | A number from 0 to 1 that the model outputs for each class |

Full definitions and default values are in the "Glossary" chapter.

## Choosing how to train

| Task | Tool |
|------|------|
| Train a new model on your data | **Training wizard**, scenario "Train from scratch" |
| Adapt an existing model to another population or recording conditions | **Training wizard**, scenario "Fine-tune existing model", or the **Fine-tune** button in **Models** |
| Repeat a single step, run hyperparameter search on its own, continue interrupted work | The **Pipeline** board |

Use the wizard for your first training run. It checks the data, fills in default values and runs the steps in the right order.

Recommendation. If you have few labeled recordings, start by fine-tuning a built-in model: it has already learned to tell the sounds apart and needs fewer new examples. If your sounds or recording conditions differ strongly from the built-in models, train from scratch, but prepare more labels.

## Preparing data

Before training, check that:

1. The runtime is running on the **Home** page.
2. The project has WAV recordings and annotations for them: Audacity-style label text files in the project's `annotations/` folder. An annotation has the same name as its recording (`clip.wav` and `clip.txt`).
3. The recording table `recording_table.csv` exists. The app creates it when you add recordings.

**Important.** Without a paired annotation (a `.txt` with the same name as the WAV), the wizard and the pipeline steps from "Label arrays" onward do not start. In that case the wizard reports "Recordings have no paired annotation files". Recordings without annotations are not used in training.

If the annotations name sounds differently from the model classes (for example `buzzing` instead of `BUZZ`), you do not need to rename the files. Set label synonyms in step 2 of the wizard. The wizard writes them to `call_equivalences.json`.

Recommendations for labeling:

- Label every audible sound of the chosen classes, not only the clear examples.
- Place interval boundaries where the sound starts and ends. The model learns boundaries from your labels, so imprecise boundaries give imprecise intervals in the results.
- Use labels from different recordings, places and conditions. The model then works better on new recordings.
- Each class needs enough examples. The model will not learn a class that has very few labels.

## Training wizard {#wizard}

The wizard has five steps: "Scenario", "Data and classes", "Spectrograms", "Model", "Check". You can go back at any step. **Save draft** writes the parameters to `*_orcai_parameter.json`.

Hyperparameter search is not a separate wizard scenario. You turn it on in step 5 when training from scratch, or run it from the **Pipeline** board.

### Step 1. Scenario

- **Train from scratch.** The wizard prepares spectrograms, labels, snippets and TVT datasets, then runs training and the test. You need annotated recordings. You choose the classes.
- **Fine-tune existing model.** Training continues from the weights of the selected model. Classes and spectrogram parameters are inherited and cannot be changed. See "Fine-tuning".

### Step 2. Data and classes

The step shows the recording table, the annotations folder (`annotations/`) and the label synonyms. Under the recording table the app reports how many recordings there are, how many have annotations and how many do not. Recordings without annotations will be skipped.

**Model classes.** For each class the table shows the number of labels in the annotations, the number of recordings, the total duration and the coverage. The selected classes go into the `calls` field of the parameter file. You can turn a class off. If a class has very few examples, the wizard writes "{class} disabled (examples: …, recordings: …) — the model will not learn this class". Add labels for that class or leave it off. If no class is selected, the wizard asks you to select at least one.

**Label synonyms.** A synonym is the annotation label that means a model class. For example, `buzzing` for class `BUZZ`. Each class takes one synonym. Labels outside the class list are ignored. Edits in the table are saved at once to `call_equivalences.json`.

If a class has no synonym, the wizard opens the "Not every class has a synonym" dialog when you move on. **Continue anyway** records the class code as its own synonym (`BUZZ` → `BUZZ`). This does not add a readable name in the "Type" column. Synonyms you already entered stay as they are.

### Step 3. Spectrograms and snippets

The parameters in this step define how sound becomes training examples. The default values come from orcAI and suit killer whale recordings. Change them only if you know why.

**Important.** The spectrogram parameters are tied to the model: it learns from spectrograms made with exactly these parameters and stores them in its own parameter file. This is why they are locked in fine-tuning.

| Parameter | Default | What it is | When to change |
|-----------|---------|------------|----------------|
| Sampling rate (`sampling_rate`) | 48,000 Hz | The rate all recordings are resampled to | Only if you train a model for a different kind of recording. The built-in models work at 48,000 Hz |
| `nfft` | 512 | Size of the fast Fourier transform window, in samples: about 10.7 ms at 48,000 Hz | A larger window gives finer frequency resolution and coarser time resolution. Short impulsive sounds are harder to see with a large window |
| Window step (`n_overlap`) | 256 | How many samples the window moves each step. In orcAI this is a step, not an amount of overlap. It can be larger than the window size | A smaller hop gives more detail in time and more data. A larger hop is coarser in time |
| Frequency range (`freq_range`) | 0–16,000 Hz | The part of the spectrum the model sees | Narrow it if your recordings have no useful sound outside the range |
| Brightness quantiles (`quantiles`) | 0.01 and 0.999 | Limits used to bring brightness to a common scale. They cut off the quietest and loudest values | Usually left alone |
| Snippet duration (`snippet_duration`) | 4 s | Duration of one example: the window the model sees | It must fit your longest sounds with some margin |
| Snippets per second (`snippets_per_sec`) | 3 | Slicing density inside a segment. A higher value gives more examples and uses more disk space | Raise it if you have little data, and mind the disk space |
| Segment length (`segment_duration`) | 200 s | A recording is processed in segments of this length. orcAI skips a recording shorter than one segment entirely | Lower it if you have many short recordings |
| Empty-snippet fraction (`fraction_removal`) | 0.99 | What fraction of snippets without labels is dropped. Recordings contain far more empty stretches than sounds; without discarding, training would focus mostly on them | Usually left alone. It affects the unfiltered test (see below) |
| Train / val / test split | 0.8 / 0.1 / 0.1 | How examples are divided between the sets. The sum must equal 1 | Change it if one of the sets has too few examples |

At the bottom of the step the app shows how many snippets remain after empty ones are dropped.

### Step 4. Model and training

This step sets the neural network and the course of training. The default values match the built-in orcAI models. In them the kernel size is 5 and dropout is 0.3. The default parameter file inside the orcAI package has other values for these two parameters (3 and 0.5), so a project created directly with the orcAI command may show them.

**Restore defaults** resets all parameters except the model name to the wizard's values. **Open JSON** shows what will be written to the project's `orcai_parameter.json`. Other keys in the file stay.

Recommendation. For the first training run, keep the default values. If the result is not good enough, better labels and more examples usually help more than tuning the network.

**Main parameters (group "Training loop")**

| Parameter | Default | What it is | When to change and what you risk |
|-----------|---------|------------|----------------------------------|
| Model name (`name`) | `orcai-` and the project name | Name of the model folder in `models/`. It cannot contain `/`, `\` or `..` | Choose a clear name. A name that already exists overwrites that folder (see step 5) |
| Architecture (`architecture`) | `ResNetLSTM` | Type of network. `ResNetLSTM` has ResNet convolution blocks and two bidirectional LSTM layers that take neighboring moments in time into account. `ResNet1DConv` has the same blocks without LSTM | `ResNetLSTM` is the orcAI default. `ResNet1DConv` is simpler but ignores neighboring moments in time |
| Epochs (`epochs`) | 30 | Maximum number of passes over the training set. Training can end earlier | Raise it if the metric on the validation set is still rising at the end |
| Batch size (`batch_size`) | 64 | How many snippets are processed per step | Recommendation: lower it if memory runs out. The number of snippets you need depends on it (see below) |
| Learning rate (`learning_rate`) | `1e-4` | Step size of the Adam optimizer. Too large and training is unstable, too small and it is slow | Lower it if Loss jumps around. Raise it with care |
| Shuffle (`shuffle`) | on | Training batches are shuffled | Usually left alone |

**Network (group "Network").** Change rarely.

| Parameter | Default | What it is | When to change and what you risk |
|-----------|---------|------------|----------------------------------|
| Convolution filters (`filters`) | 30, 40, 50, 60 | Number of channels in the convolution blocks, comma-separated | More channels give the network more capacity, longer training and a higher risk of overfitting |
| Kernel size (`kernel_size`) | 5 | Size of the piece of spectrogram a convolution looks at | Usually changed during hyperparameter search |
| Dropout (`dropout_rate`) | 0.3 | Fraction of neurons randomly switched off during training. It guards against overfitting, where the model memorizes examples instead of general patterns | Raise it at signs of overfitting: quality rises on the training set but not on the validation set |
| LSTM units (`lstm_units`) | 128 | Size of the internal state of the LSTM layers. `ResNetLSTM` only | More gives more capacity and longer training |
| Conv initializer (`conv_initializer`) | `he_normal` | How the initial convolution weights are set | Usually left alone |
| LSTM initializer (`lstm_initializer`) | `glorot_uniform` | The same for LSTM | Usually left alone |

**Stopping and schedule (group "Stopping and schedule")**

| Parameter | Default | What it is |
|-----------|---------|------------|
| Monitor metric (`monitor`) | `val_MBA` | The measure used to follow training, pick the best model and decide when to stop. `val_MBA` is masked binary accuracy on the validation set: the share of correct "class sound present or not" answers, counted only where the recording has labels |
| Early stopping patience (`EarlyStopping_patience`) | 10 | Training ends when the metric has not improved for this many epochs in a row. The weights of the best epoch are kept |
| Reduce LR: patience (`ReduceLROnPlateau_patience`) | 3 | How many epochs without improvement to wait before lowering the learning rate |
| Reduce LR: factor (`ReduceLROnPlateau_factor`) | 0.5 | By what factor the learning rate is lowered |
| Minimum LR (`ReduceLROnPlateau_min_learning_rate`) | `1e-7` | The learning rate never goes below this value |

**Sampling and weights (group "Sampling and weights")**

| Parameter | Default | What it is |
|-----------|---------|------------|
| RNG seed (`seed`) | 0 | Starting value of the random number generator. It makes the split and the initialization repeatable with the same data |
| Class weights (`call_weights`) | `null` | Without weights, errors in all classes count equally. `balanced`: weight is inversely proportional to the number of examples of the class (the `sklearn` formula). `max`: the weight of a class is the number of examples of the most frequent class divided by the number of examples of that class. `uniform`: all weights equal 1. With `balanced` and `max`, rare classes get a larger weight. Use them when classes are strongly imbalanced |

At the bottom of the step the first figure is the time for all of training at the epochs and batches set on the step: “All of training (30 epochs) takes about 4 hours 10 minutes, from 3750 batches per epoch.” When fewer batches fit in the training set, the line then says how long this run takes: “Only 53 batches fit in the training set, so this run takes about 2 hours.” When there are few batches, one epoch is not scaled below 4 minutes: “All of training (30 epochs of 53 batches) takes about 2 hours. One epoch takes about 4 minutes.” Hours and minutes are written out. After each epoch in which the metric improved, a checkpoint is saved.

**Batches per epoch.** The parameters `n_batch_train`, `n_batch_val` and `n_batch_test` set how many batches are taken from each set per epoch. The defaults are 3750, 375 and 375. A training epoch is `n_batch_train` batches of `batch_size` snippets.

Each set needs at least `n_batch × batch_size` snippets. With the defaults the training set needs 3750 × 64 = 240,000 snippets. If there are fewer, orcAI on the command line fails with "larger than available snippets".

**If there are not enough snippets.** orcAI does not lower the batch count to fit the data. orcAI Desktop does this before the run:

1. Before splitting into sets and before training, the app counts the actual snippets in train, val and test. It counts the way orcAI does, after dropping empty fragments.
2. For each set it compares the snippet count with the required one (`n_batch × batch_size`).
3. If there are fewer snippets, the batch count is lowered to the largest value that fits whole: the snippet count divided by the batch size, rounded down.
4. The new values are written to a temporary copy of the parameter file that orcAI receives. The project's parameter file does not change.

Example. Batch size is 64. The parameters ask for 3750 batches, so 240,000 snippets are needed. After empty fragments are dropped, the training set has 3400. The app uses 3400 ÷ 64 = 53 batches, and the remainder of 8 is dropped. The validation and test sets are handled the same way.

If any set does not have enough snippets for even one batch, there is nothing to lower and orcAI fails with an error. In that case lower the batch size, change the train / val / test split or add annotated recordings.

**The "Snippets" indicator.** It compares the snippet count with the values in the project parameters, not with the adjusted copy. Yellow means the parameters ask for more batches than the data can give, and the app will lower them automatically. This is not an error, but in each epoch the model sees fewer examples than set, so epochs become shorter.

To turn the indicator green, do one of these:

- set a batch count in step 4 that is not larger than the one in the log;
- lower the batch size;
- add annotated recordings.

**Where to see the substituted values.** In **Jobs**, select the `create-tvt-snippet-tables` or `train` job and open the **Log** tab in the console at the bottom of the window. The log has a line `Clamped n_batch_* to fit filtered snippet table` with the new values, for example `n_batch_train: 3750→53 (3400 after filter)`.

**Snippet calculator.** The **Calculate…** button next to the "Batches per epoch" field opens the calculator. It analyzes the project's recordings and annotations the way orcAI does and shows for each set:

- how many snippets were cut and how many of them contain sounds;
- how many remain after empty fragments are dropped;
- how many are needed with the current settings;
- the maximum and suggested number of batches.

If a snippet table with the same settings already exists, the numbers come from it and are exact. Otherwise the calculator gives an estimate and suggests a batch count with a 10% margin, because orcAI picks fragments at random. **Apply suggested** copies the values into the wizard. The calculator warns about recordings shorter than one segment: orcAI skips them entirely.

### Step 5. Check and launch

The wizard checks the settings once more and shows the checks and the launch plan.

| Check | What it verifies |
|-------|------------------|
| Data | Number of annotated recordings and classes |
| Disk space | Whether there is enough space. If not, launch is blocked with "Not enough disk space" |
| Parameters | The train / val / test split sums to 1 and the frequency range is valid |
| Class imbalance | The app names the most frequent and the rarest selected class and how many times rarer the second one is, when the gap is at least 5×. It also lists every class with fewer than 200 labels. This is a Desktop check, not an orcAI one. With balanced or max class weights, the wizard says they compensate for the frequency gap. The warning about classes under 200 labels stays |
| Duration | Estimate of the full run from the current parameters |
| Model name | Whether the folder is free or taken. If taken, training overwrites it |

Each step of the plan takes its time from the current settings. Training uses the same estimate as the Model step: the number of epochs and how many batches fit in the training set. Spectrograms depend on the length of the recordings, the sampling rate and the FFT window. Snippet tables depend on how many fragments are cut. The dataset and the test depend on the batches that fit in the sets. Hyperparameter search depends on the number of combinations in the grid and on the search epochs. This is still a rough estimate, not a measurement on this computer.

There are two ways to launch:

- **Start training**: data preparation, training and a test on the test set;
- **Data preparation only**: all preparation steps without training. Use it to confirm in advance that there are enough examples.

All steps are queued in **Jobs** and run one after another. If a wizard plan is already running on the **Pipeline** board, a new launch is not accepted: wait for it to finish or press **Cancel plan**.

The same step sets the launch options:

- **Tune hyperparameters** (training from scratch only). A search runs before training. See "Hyperparameter search". The search runs sequentially by default. The `-pl` flag is hidden in the Desktop UI and is not shown on wizard step 5.
- **Dataset compression (`-ct`)**. GZIP by default: files take less space.
- **Unfiltered test (`-tu`)**. See below.

**Unfiltered test.** When preparing data, orcAI drops almost all fragments without labels (the "Empty-snippet fraction" parameter). In a field recording there are far more empty stretches than sounds. The ordinary test does not see them either, so its score can be higher than what you get in real use.

The `test` step is always in the plan. Step 5 has an **Unfiltered test (-tu)** checkbox. It adds two actions: when slicing snippets, orcAI creates one more test set without dropping empty fragments (`-uts`, the file `test_unfiltered.csv.gz`), and `test` checks the model on it as well, empty ones included.

In the "Unfiltered set size (`-n_uts`)" field you can set the size of that set. If you leave it empty, orcAI takes as many snippets as the training table has. If there are fewer test snippets, orcAI takes the maximum number of whole batches of test snippets and writes this to the log.

Preparation with this checkbox takes more time and space. Recommendation: turn it on if the model will work on long field recordings and you need an estimate of false detections. You can leave it off for a first trial run.

## Pipeline {#pipeline}

The **Pipeline** board shows the orcAI training steps and the state of each. The state comes from the files in the project folder. If you delete the result of a step, the board shows that the step needs to run again.

While a wizard plan runs, the board says "Running training wizard plan steps": the steps run automatically and you should not start them by hand. To run steps by hand, first check `orcai_parameter.json` in Project parameters.

### Step states

| State | Meaning |
|-------|---------|
| Not run | The step has not been run yet |
| Queued / Running | The step is waiting in the queue or is running |
| Done | The result of the step was found on disk |
| Outdated | Data or parameters have changed. It is better to run the step again |
| No data | The result of the previous step or the files needed to start are missing |
| Error | The step finished with an error. The cause is in the job log |

### Pipeline steps

| Step | orcAI command | Purpose |
|------|---------------|---------|
| Spectrograms | `create-spectrograms` | Turns recordings into spectrograms |
| Label arrays | `create-label-arrays` | Turns annotations into labels the model understands, using the label synonyms |
| Snippet table | `create-snippet-table` | Decides where in the recordings examples are cut |
| TVT tables | `create-tvt-snippet-tables` | Splits examples into train / val / test sets. orcAI checks here whether there are enough examples for the set number of batches |
| TVT datasets | `create-tvt-data` | Builds the data the model learns from |
| Hyperparameter search | `hpsearch` | Optional step (see below) |
| Training | `train` | Trains the model |
| Testing | `test` | Evaluates the model on the test set |

There are eight steps. Hyperparameter search is optional: you can start training without it. The other steps run in order, and each can be run on its own if the previous ones are done.

### Data readiness indicators

The board has indicators on the left. Two of them concern labeling.

**Annotations.**

- Green: at least one recording with a paired `.txt` was found.
- Yellow with "0 of N": there are no paired `.txt` files (N is the number of recordings). While the indicator is yellow, the wizard and the steps from "Label arrays" onward do not start.

**Recordings without annotations.**

- Green: every recording has a paired `.txt`.
- Yellow: shows how many recordings will be skipped. If at least one recording has a paired `.txt`, you can run the steps. Recordings without a `.txt` are not used in training.

The other indicators are "Classes", "Snippets", "Free disk space" and "Accelerator" (CPU or GPU).

## Hyperparameter search {#hpsearch}

Hyperparameters are parameters that you set before training and that training does not learn itself: the number of filters, the kernel size, dropout, the LSTM size, the batch size. The search tries combinations of them and finds the one with which the model learns best. orcAI uses the Hyperband algorithm from KerasTuner for this.

The search takes a long time: it trains many trial models, and the wizard warns that the run is longer than a normal training run. You do not need it for a first training run. The defaults are a sound starting point.

There are two ways to run it:

- turn on **Tune hyperparameters** in step 5 of the wizard when training from scratch;
- run the "Hyperparameter search" step on the **Pipeline** board. It needs ready TVT datasets.

**Configure…** opens "Hyperparameter search settings": the list of values for each parameter, the number of epochs per trial (`tuner.max_epochs`, 15 by default) and the early stopping patience per trial (`tuner.early_stopping_patience`, 10 by default). **Reset to orcAI defaults** restores the original grid. The default grid:

| Parameter | Candidates |
|-----------|------------|
| `filters` | `set1`: 10, 20, 30, 40; `set2`: 20, 30, 40, 50; `set3`: 30, 40, 50, 60 |
| `lstm_units` | 64, 128 |
| `dropout_rate` | 0.3, 0.4, 0.5 |
| `kernel_size` | 3, 5, 7 |
| `batch_size` | 64 |

If the search is included in the wizard, the found values of `filters`, `kernel_size`, `dropout_rate`, `batch_size` and `lstm_units` are applied before training. The log records this with the line "Applied hpsearch best". They go into a temporary copy of the parameters, and the project's parameter file does not change. The search result is not applied in fine-tuning.

In the default grid `batch_size` has a single value, so the search does not change the batch size. The search runs sequentially by default. The `-pl` flag is hidden in the Desktop UI.

## Fine-tuning {#finetune}

In fine-tuning the model does not learn from scratch but continues to learn from the weights of an existing model. This lets you adapt the Icelandic model `orcai-isl-v1` to recordings from another place. The wizard runs the same preparation steps on your data, then `train` with the base model loaded, and the test.

In step 2 you pick the base model from the groups "Built-in" and "Trained in project". Weights and architecture come from it. The original folder is not overwritten.

You cannot change what is built into the base model: the classes, the spectrogram and snippet parameters, the input shape and the architecture. They appear in the block "Inherited from the selected model and not editable". To change them, train from scratch: otherwise the weights will not match in shape. In step 3 only the train / val / test split for the new data can be changed. Class weights can also be changed in fine-tuning.

The wizard shows the table "Base classes ↔ new annotations" with a status for each class: "sufficient", "few examples" or "not in new data — class kept but will not improve". A class with no new examples stays in the model but will not improve.

If at least one class of a model matches your annotations, only the shared classes are fine-tuned and the other weights stay. A model with no shared classes stays in the list but cannot be selected ("no shared classes").

**Important.** Give the new model a name different from the base model's. If the names match, the wizard writes "New model name matches the base — that folder would be overwritten. Choose another name." and does not continue. If a folder with that name already exists, it asks you to choose another name.

Recommendation. Do not raise the learning rate in fine-tuning: a large step can destroy what the model has already learned.

## Training monitor {#monitor}

The **Monitor** button on the pipeline board becomes available when the "Training" step starts. It stays available while a snapshot of the previous run exists. While training runs, the button shows a green indicator. Before the step starts and after it stops, the indicator is off.

The monitor opens in a separate window. You can minimize or hide the main window with the close button or ⌘W, and the monitor window stays. Closing the monitor window does not stop training. Quitting the app completely (⌘Q) stops the runtime and interrupts training.

The monitor shows:

- the epoch, Loss, LR, elapsed time and remaining time;
- a line "Epoch N · k of n batches";
- a chart of the metric by epoch. The grey line is the training set, the green one is the validation set, which the model does not learn from;
- the status: checkpoint, early stopping ("n of N without improvement"), LR reduction, dataset and accelerator.

How to read the chart. If the green line rises, the model is learning. If the green line has stopped rising while the grey one keeps rising, overfitting is possible. After several epochs without improvement the learning rate is lowered, and then training stops and the best model is kept. Loss is the value of the loss function: the lower it is, the smaller the model's error on the training examples. LR is the current learning rate.

**Stop** interrupts training. The latest checkpoint stays in the model folder. **Open folder** opens the model folder. When training finishes successfully, the monitor shows "Done". After you stop it, it shows "Stopped".

## Evaluating a model

After training, the "Testing" step evaluates the model on the test set. Results and comparison with other models are in **Models** (see the "Models" chapter).

Recommendation. Judge the model not only by the overall score but by each class. A rare class can score low while the overall score is high. Check the model on several recordings that were not in training: open the results in **Predictions → Analysis** and compare them with what you hear.

## Disk space

Spectrograms and prepared data take a lot of space. The amount depends on the number and length of recordings, the snippet slicing density and the compression. In step 3 the wizard shows an estimate of the spectrogram size, and in step 5 it compares the space needed with the free space. If there is not enough, launch is blocked with "Not enough disk space". On the **Pipeline** board the "Free disk space" indicator shows the same. Free up disk space or move the project to another disk. The GZIP format for datasets saves space.

## Quick checklist

1. Start the runtime on the **Home** page.
2. Make sure the project has recordings and annotations with matching names.
3. Open the wizard and choose "Train from scratch" or "Fine-tune existing model".
4. Select the classes and, if needed, set the label synonyms.
5. In steps 3 and 4 keep the default values. If snippets are short, the app adjusts the batch counts itself.
6. In step 5 check the model name and the free space. Start training and follow it in the monitor.
7. When it finishes, evaluate the model in **Models** and, if needed, choose it for predictions with **Use**.
