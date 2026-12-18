package trick.jobperf;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class JobStatsTest {

    @Test
    public void sortByMinValueUsesDescendingRunDurations() {
        ArrayList<JobExecutionEvent> events = new ArrayList<JobExecutionEvent>();
        events.add(new JobExecutionEvent("1", false, false, 0, 2));
        events.add(new JobExecutionEvent("2", false, false, 3, 7));
        events.add(new JobExecutionEvent("3", false, false, 8, 9));
        events.add(new JobExecutionEvent("1", false, false, 20, 30));
        events.add(new JobExecutionEvent("2", false, false, 31, 38));
        events.add(new JobExecutionEvent("3", false, false, 39, 52));

        JobStats stats = new JobStats(events, null);
        stats.SortByMaxValue();
        assertEquals(Arrays.asList("3", "1", "2"), jobIds(stats));
        stats.SortByMinValue();
        assertEquals(Arrays.asList("2", "1", "3"), jobIds(stats));
    }

    private static List<String> jobIds(JobStats stats) {
        List<String> ids = new ArrayList<String>();
        for (StatisticsRecord job : stats.jobStatisticsList) {
            ids.add(job.id);
        }
        return ids;
    }
}
