package trick.rtjperf;

import java.awt.Window;
import java.awt.event.WindowEvent;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import javax.swing.JOptionPane;
import javax.swing.SwingUtilities;
import trick.common.utils.VariableServerConnection;

/**
 * Handles network communication with the Trick Variable Server.
 * Maps jobs at startup, manages thread-specific subscriptions,
 * and processes incoming real-time job execution telemetry.
 * Uses binary format for efficient data transmission.
 */
public class RTJPerfVarServerClient implements Runnable {

    private VariableServerConnection vsConnection;
    private RealTimeJobPieChart gui;
    private boolean running = true;
    private int numThreads = 1;

    // Which thread the current subscription is for. Only ever touched by the read-loop thread
    // (see doSubscribeToThread/pendingRequests). Tagged onto every frame handed to the GUI so it
    // can reject straggler frames that were already in flight from a thread it just switched
    // away from, rather than trying to time a clear against when the old stream actually stops.
    private int subscribedThreadId = 0;

    private boolean lostConnectionNotice = false;

    // Single source of truth for cycle rate (seconds). Default: 0.02s (50 Hz)
    private double currentCycleRate = 0.02;

    // Batch size for job metadata auto-discovery (50 jobs per round-trip)
    private static final int BATCH_SIZE = 50;

    // Metadata structure to track job properties
    private static class JobMeta {
        int index;
        String name;
        int thread;

        public JobMeta(int index, String name, int thread) {
            this.index = index;
            this.name = name;
            this.thread = thread;
        }
    }

    private List<JobMeta> allJobs = new ArrayList<>();
    // Only ever touched by the read-loop thread (run()) -- see pendingRequests below.
    private final List<JobMeta> activeThreadJobs = new ArrayList<>();

    // subscribeToThread()/setCycleRate() are called from other threads (e.g. a GUI thread
    // reacting to a tab click), but they both need to mutate activeThreadJobs and resubscribe
    // the live Variable Server stream in lockstep with the read loop's blocking get() calls.
    // Serializing that with a shared lock across a thread doing a tight read loop and one doing
    // an occasional request starves the occasional thread under the JVM's unfair synchronized
    // locks -- it can wait far longer than the one-cycle delay that's actually unavoidable here.
    // So instead, requests are just queued, and only the read-loop thread ever dequeues and runs
    // them, between get() calls. That keeps the connection and activeThreadJobs single-threaded
    // in practice without needing a lock, and bounds the delay to at most one data cycle.
    private final Queue<Runnable> pendingRequests = new ConcurrentLinkedQueue<>();

    // Variable Server debug verbosity (trick.var_debug()). 0 (off) by default; settable via
    // the --debug=<0-3> command-line option (see RealTimeJobPieChart.main).
    public static final int MIN_DEBUG_LEVEL = 0;
    public static final int MAX_DEBUG_LEVEL = 3;
    private final int debugLevel;

    public RTJPerfVarServerClient(VariableServerConnection vsConnection, RealTimeJobPieChart gui) {
        this(vsConnection, gui, 0);
    }

    public RTJPerfVarServerClient(VariableServerConnection vsConnection, RealTimeJobPieChart gui, int debugLevel) {
        this.vsConnection = vsConnection;
        this.gui = gui;
        if (debugLevel < MIN_DEBUG_LEVEL || debugLevel > MAX_DEBUG_LEVEL) {
            throw new IllegalArgumentException(
                    "debugLevel must be between " + MIN_DEBUG_LEVEL + " and " + MAX_DEBUG_LEVEL + ", got: " + debugLevel);
        }
        this.debugLevel = debugLevel;
    }

    /**
     * Stops the read loop and closes the underlying Variable Server connection.
     * Safe to call from any thread (e.g. in response to a Disconnect button).
     */
    public void stop() {
        running = false;
        try {
            vsConnection.close();
        } catch (IOException e) {
            // Connection is being torn down anyway.
        }
    }

    @Override
    public void run() {
        try {
            // 1. rtjperf needs prev_frame_time_seconds, which is only populated once frame
            // logging is on. We used to turn it on ourselves here with "trick.frame_log_on()",
            // but that command runs directly on this Variable Server client thread, and
            // turning frame logging on for the first time mutates the sim's live job queues
            // and data recording groups -- unsynchronized with the executive thread that is
            // simultaneously running and recording those same jobs. That race can crash the
            // sim. So we only check whether frame logging is already enabled, and require the
            // user to have turned it on themselves (e.g. via "trick.frame_log_on()" in their
            // input file, before the sim starts running) instead of enabling it here.
            if (!isFrameLoggingEnabled()) {
                showFrameLoggingRequiredDialog();
                return;
            }
            vsConnection.put("trick.var_debug(" + debugLevel + ")\n");

            // 2. Retrieve the software frame and set it as the default cycle rate
            vsConnection.put("trick.var_send_once(\"trick_sys.sched.software_frame\")\n");
            String frameResponse = vsConnection.get();
            if (frameResponse != null && frameResponse.split("\t").length >= 2) {
                try {
                    double softwareFrame = Double.parseDouble(frameResponse.split("\t")[1].trim());
                    currentCycleRate = softwareFrame;
                    gui.setSoftwareFrameRate(softwareFrame);
                } catch (Exception e) {
                    System.err.println("Failed to parse software frame, using default 0.02s.");
                    currentCycleRate = 0.02;
                }
            }

            vsConnection.put("trick.var_cycle(" + currentCycleRate + ")\n");

            // 3. Pause the variable server while configuring initial mapping
            vsConnection.put("trick.var_pause()\n");
            vsConnection.clear();

            // 4. Get Thread Count from the simulation
            vsConnection.put("trick.var_send_once(\"trick_frame_log.frame_log.num_threads\")\n");
            String threadResponse = vsConnection.get();
            if (threadResponse != null && threadResponse.split("\t").length >= 2) {
                try {
                    numThreads = Integer.parseInt(threadResponse.split("\t")[1].trim());
                } catch (Exception e) {
                    System.err.println("Failed to parse thread count, defaulting to 1.");
                }
            }

            // 5. Get Job Count from the scheduler's job vector
            int numberOfJobs = 0;
            vsConnection.put("trick.var_get_stl_size(\"trick_sys.sched.all_jobs_vector\")\n");
            String sizeResponse = vsConnection.get();
            if (sizeResponse != null && sizeResponse.split("\t").length >= 2) {
                try {
                    numberOfJobs = Integer.parseInt(sizeResponse.split("\t")[1].trim());
                } catch (Exception e) {
                    System.err.println("Failed to parse job vector size.");
                    return;
                }
            }

            // 6. Batched Job Mapping (Chunks of 50 to minimize socket round-trips)
            for (int batchStart = 0; batchStart < numberOfJobs; batchStart += BATCH_SIZE) {
                int batchEnd = Math.min(batchStart + BATCH_SIZE, numberOfJobs);
                StringBuilder varList = new StringBuilder();

                for (int i = batchStart; i < batchEnd; i++) {
                    if (i > batchStart) {
                        varList.append(", ");
                    }
                    varList.append("trick_sys.sched.all_jobs_vector[").append(i).append("].name, ");
                    varList.append("trick_sys.sched.all_jobs_vector[").append(i).append("].thread");
                }

                int expectedCount = batchEnd - batchStart;
                // Build the command with the variable list as a single Python string
                String cmd = "trick.var_send_once(\"" + varList.toString() + "\", " + (expectedCount * 2) + ")\n";

                vsConnection.put(cmd);
                String batchResponse = vsConnection.get();

                if (batchResponse != null && batchResponse.split("\t").length > 0) {
                    String[] tokens = batchResponse.split("\t");

                    // Token 0 is msg type (5). Each job produces 2 values (name & thread ID).
                    if (tokens.length >= (expectedCount * 2) + 1) {
                        for (int i = 0; i < expectedCount; i++) {
                            try {
                                int nameIdx = 1 + (i * 2);
                                int threadIdx = nameIdx + 1;

                                String name = tokens[nameIdx].trim().replace("\"", "");
                                int threadId = Integer.parseInt(tokens[threadIdx].trim());
                                int jobIndex = batchStart + i;

                                allJobs.add(new JobMeta(jobIndex, name, threadId));
                            } catch (Exception e) {
                                System.err.println(
                                        "Error parsing batch job at relative index " + i + ": " + e.getMessage());
                            }
                        }
                    } else {
                        System.err.println("Warning: Batch response had fewer tokens than expected. " + "Expected "
                                + ((expectedCount * 2) + 1) + ", got " + tokens.length);
                    }
                }
            }

            // Register all discovered jobs with the GUI
            List<String> jobNamesList = new ArrayList<>();
            for (JobMeta job : allJobs) {
                jobNamesList.add(job.name);
            }
            gui.registerAllJobs(jobNamesList);

            // Initialize GUI thread selection and subscribe to Thread 0
            gui.initializeThreads(numThreads, this);
            // We're still the only thread touching the connection at this point, so just
            // run the subscription directly rather than round-tripping through the queue.
            doSubscribeToThread(0);

            // 7. Data Reading Loop (Binary format)
            while (running) {
                try {
                    // Run any subscribeToThread()/setCycleRate() requests queued up by other
                    // threads (e.g. the GUI thread reacting to a tab click) here, on the
                    // read-loop thread, before deciding how many values to expect next. Both
                    // of those resize activeThreadJobs and change what the Variable Server is
                    // actually streaming, so they must never run concurrently with (or in
                    // between) computing the expected count and consuming it below -- otherwise
                    // the expected count goes stale mid-read, every token after it shifts, and
                    // parsing throws (e.g. the integer mode field reading back as a job duration
                    // like "0.0").
                    Runnable pending;
                    while ((pending = pendingRequests.poll()) != null) {
                        pending.run();
                    }

                    // Get data from Variable Server in binary format
                    // The get() method handles binary parsing and returns tab-delimited values
                    String line = vsConnection.get(3 + activeThreadJobs.size());

                    if (line == null || line.isEmpty()) {
                        continue;
                    }

                    String[] tokens = line.split("\t");
                    if (tokens.length >= 4) {
                        processFrameData(tokens);
                    }
                } catch (Exception e)
                {
                    if (!lostConnectionNotice)
                    {
                        System.err.println("Error reading data: " + e.getMessage());
                        lostConnectionNotice = true;
                    }
                        

                }
            }
        } catch (IOException e) {
            System.err.println("Variable Server connection lost: " + e.getMessage());
        }
    }

    /**
     * Checks whether frame logging is currently enabled in the connected sim.
     *
     * @return true if trick_frame_log.frame_log.frame_log_flag reads back non-zero.
     */
    private boolean isFrameLoggingEnabled() throws IOException {
        vsConnection.put("trick.var_send_once(\"trick_frame_log.frame_log.frame_log_flag\")\n");
        String response = vsConnection.get();
        if (response != null) {
            String[] tokens = response.split("\t");
            if (tokens.length >= 2) {
                try {
                    return Integer.parseInt(tokens[1].trim()) != 0;
                } catch (NumberFormatException e) {
                    System.err.println("Failed to parse frame_log_flag response: " + response);
                }
            }
        }
        return false;
    }

    /**
     * Pops up a dialog telling the user frame logging isn't enabled in the sim, with a
     * single "Exit" button that closes the GUI. Blocks (on the EDT) until dismissed.
     */
    private void showFrameLoggingRequiredDialog() {
        Runnable showDialog = () -> {
            Object[] options = {"Exit"};
            JOptionPane.showOptionDialog(
                    gui,
                    "Frame logging must be enabled in the simulation for RTJPerf to work.\n"
                            + "Enable it in the sim (for example, by calling trick.frame_log_on()\n"
                            + "from the input file before the sim starts running) and reconnect.",
                    "Frame Logging Not Enabled",
                    JOptionPane.DEFAULT_OPTION,
                    JOptionPane.ERROR_MESSAGE,
                    null,
                    options,
                    options[0]);
            closeGui();
        };

        if (SwingUtilities.isEventDispatchThread()) {
            showDialog.run();
        } else {
            try {
                SwingUtilities.invokeAndWait(showDialog);
            } catch (Exception e) {
                // Couldn't even show the dialog -- at least stop reading/talking to the sim.
                stop();
            }
        }
    }

    /**
     * Closes this RTJPerf window rather than assuming it owns the whole JVM, so this client
     * is safe to use both from the stand-alone RTJPerf tool (whose JFrame is configured with
     * {@code EXIT_ON_CLOSE} in {@link RealTimeJobPieChart#main}) and when {@code gui} is
     * embedded inside a larger application, which may instead dispose, hide, or just remove
     * its enclosing window/tab on close. Dispatching a synthetic WINDOW_CLOSING event defers
     * to whatever default close operation the enclosing window was actually configured with,
     * the same as the user clicking its close button would.
     */
    private void closeGui() {
        stop();
        if (gui != null) {
            Window window = SwingUtilities.getWindowAncestor(gui);
            if (window != null) {
                window.dispatchEvent(new WindowEvent(window, WindowEvent.WINDOW_CLOSING));
            }
        }
    }

    /**
     * Processes frame data from the Variable Server.
     * Expected format: [time_tics, time_tic_value, mode, job_duration_1, job_duration_2, ...]
     */
    private void processFrameData(String[] tokens) {
        double simTime = 0.0;
        int mode = 5;

        try {
            double timeTics = Double.parseDouble(tokens[0].trim());
            double timeTicValue = Double.parseDouble(tokens[1].trim());
            if (timeTicValue > 0) {
                simTime = timeTics / timeTicValue;
            }
            mode = Integer.parseInt(tokens[2].trim());
        } catch (Exception e) {
            System.err.println("Error parsing time/mode data: " + e.getMessage());
            return;
        }

        String modeStr = getModeString(mode);
        List<RealTimeJobPieChart.JobDuration> frameData = new ArrayList<>();
        Map<String, Double> aggregatedDurations = new HashMap<>();

        // processFrameData() is always called from the read-loop thread, right after it reads
        // `tokens` off the wire, and activeThreadJobs is now only ever touched by that same
        // thread (see pendingRequests) -- so this is just a plain copy, not a race guard.
        List<JobMeta> currentJobsSnapshot = new ArrayList<>(activeThreadJobs);

        // Parse job durations
        for (int i = 0; i < currentJobsSnapshot.size(); i++) {
            int tokenIdx = i + 3;
            if (tokenIdx < tokens.length) {
                try {
                    double duration = Double.parseDouble(tokens[tokenIdx].trim());
                    if (duration > 0.0 && duration < 100.0) {
                        if (duration < 0.000001) {
                            duration = 0.000001; // Floor value for UI rendering
                        }
                        JobMeta meta = currentJobsSnapshot.get(i);
                        aggregatedDurations.put(meta.name, aggregatedDurations.getOrDefault(meta.name, 0.0) + duration);
                    }
                } catch (Exception e) {
                    // Skip this job if parsing fails
                }
            }
        }

        for (Map.Entry<String, Double> entry : aggregatedDurations.entrySet()) {
            frameData.add(new RealTimeJobPieChart.JobDuration(entry.getKey(), entry.getValue()));
        }

        gui.updateFrameData(subscribedThreadId, simTime, modeStr, frameData);
    }

    /**
     * Requests a switch of the Variable Server subscription to monitor jobs on a specific
     * thread. Safe to call from any thread (e.g. a GUI thread reacting to a tab click) --
     * the actual subscription change is queued and performed by the read-loop thread between
     * get() calls, so it never races with it. Returns immediately; the switch may lag by up
     * to one data cycle while the read loop finishes whatever it's currently doing.
     *
     * @param threadId The ID of the execution thread to monitor.
     */
    public void subscribeToThread(int threadId) {
        pendingRequests.add(() -> doSubscribeToThread(threadId));
    }

    /**
     * Performs the actual subscription switch. Must only ever be called from the read-loop
     * thread (either directly during initial setup, before the read loop starts, or via
     * pendingRequests once it's running) -- see the comment on {@link #pendingRequests}.
     * Batches var_add commands to avoid exceeding the 8192-byte message limit.
     */
    private void doSubscribeToThread(int threadId) {
        try {
            // Step 1: Pause and clear the old subscription
            vsConnection.put("trick.var_pause()\n");
            vsConnection.put("trick.var_clear()\n");
            vsConnection.put("trick.var_set_copy_mode(1)\n");
            vsConnection.put("trick.var_cycle(" + currentCycleRate + ")\n");

            // Step 2: Switch to binary format (no names to reduce packet size)
            vsConnection.setBinaryNoNames();

            // Step 3: Add the core simulation state variables
            vsConnection.put("trick.var_add(\"trick_sys.sched.time_tics\")\n");
            vsConnection.put("trick.var_add(\"trick_sys.sched.time_tic_value\")\n");
            vsConnection.put("trick.var_add(\"trick_sys.sched.mode\")\n");

            // Step 4: Build the list of active jobs for this thread
            subscribedThreadId = threadId;
            activeThreadJobs.clear();
            for (JobMeta job : allJobs) {
                if (job.thread == threadId) {
                    activeThreadJobs.add(job);
                }
            }

            // Step 5: Batch var_add commands to avoid exceeding 8192-byte message limit
            // Each var_add line is roughly 70-80 bytes. Use batch size of 30 to stay well under limit.
            final int VAR_ADD_BATCH_SIZE = 30;
            for (int i = 0; i < activeThreadJobs.size(); i += VAR_ADD_BATCH_SIZE) {
                int batchEnd = Math.min(i + VAR_ADD_BATCH_SIZE, activeThreadJobs.size());

                StringBuilder batchCommands = new StringBuilder();
                for (int j = i; j < batchEnd; j++) {
                    JobMeta job = activeThreadJobs.get(j);
                    batchCommands
                            .append("trick.var_add(\"trick_sys.sched.all_jobs_vector[")
                            .append(job.index)
                            .append("].prev_frame_time_seconds\")\n");
                }

                vsConnection.put(batchCommands.toString());
                // Small delay to allow Variable Server to process batch
                Thread.sleep(5);
            }

            // Step 6: Unpause and start the cyclic stream
            vsConnection.put("trick.var_unpause()\n");
            vsConnection.put("trick.var_send()\n");

        } catch (IOException e) {
            System.err.println("Failed to update thread subscription: " + e.getMessage());
        } catch (InterruptedException e) {
            System.err.println("Thread interrupted during subscription: " + e.getMessage());
        }
    }

    /**
     * Requests an update of the data cycle rate for both the Variable Server stream and local
     * tracking state. Safe to call from any thread; like {@link #subscribeToThread}, the actual
     * change is queued and applied by the read-loop thread between get() calls.
     *
     * @param cycleSeconds The new cycle period in seconds (e.g., 0.02 = 50 Hz).
     */
    public void setCycleRate(double cycleSeconds) {
        pendingRequests.add(() -> doSetCycleRate(cycleSeconds));
    }

    /**
     * Performs the actual cycle rate change. Must only ever be called from the read-loop
     * thread -- see the comment on {@link #pendingRequests}.
     */
    private void doSetCycleRate(double cycleSeconds) {
        this.currentCycleRate = cycleSeconds;
        try {
            StringBuilder cmd = new StringBuilder();
            cmd.append("trick.var_pause()\n");
            cmd.append("trick.var_cycle(").append(cycleSeconds).append(")\n");
            cmd.append("trick.var_unpause()\n");
            cmd.append("trick.var_send()\n");
            vsConnection.put(cmd.toString());
        } catch (IOException e) {
            System.err.println("Failed to update cycle rate: " + e.getMessage());
        }
    }

    private String getModeString(int modeId) {
        switch (modeId) {
            case 0:
                return "Initialization";
            case 1:
                return "Freeze";
            case 4:
                return "Step";
            case 5:
                return "Run";
            case 6:
                return "Exit";
            default:
                return "Unknown (" + modeId + ")";
        }
    }
}
