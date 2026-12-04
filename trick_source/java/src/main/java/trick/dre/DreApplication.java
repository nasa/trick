// ========================================
// Package
// ========================================
package trick.dre;

// ========================================
// Imports
// ========================================

import java.awt.*;
import java.awt.event.ActionEvent;
import java.awt.event.KeyEvent;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.io.*;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.swing.*;
import javax.swing.tree.TreePath;
import javax.xml.parsers.ParserConfigurationException;
import org.jdesktop.application.Action;
import org.jdesktop.application.Application;
import org.jdesktop.application.View;
import org.jdesktop.swingx.JXButton;
import org.jdesktop.swingx.JXLabel;
import org.jdesktop.swingx.JXPanel;
import org.jdesktop.swingx.JXTextField;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import trick.common.TrickApplication;
import trick.common.ui.UIUtils;
import trick.common.ui.components.NumberTextField;
import trick.common.ui.panels.ListPanel;
import trick.sie.utils.*;

/**
 * Dre - data recording editor application.
 *
 * @author Hong Chen
 * @author Scott Fennell
 * @since Trick 10
 * @since Trick 17
 */
public class DreApplication extends TrickApplication {
    // ========================================
    // Public data
    // ========================================

    // ========================================
    // Protected data
    // ========================================
    protected static String sieResourcePath = null;

    // ========================================
    // Private Data
    // ========================================
    private String single_prec_only;
    private String frequency;
    private String format;
    private String buffering;
    private final List<String> variables = new ArrayList<>();

    /**
     * The menu check box for Single Precision.
     */
    private JCheckBoxMenuItem singlePrecisionCheckBox;

    /**
     * Popup window for clicking a tree node
     **/
    private JPopupMenu treePopup = null;

    /** S_sie.resource xml parser */

    /**
     * The sim objects top level instances
     */
    private Collection<SieTemplate> rootTemplates;

    /**
     * The variable (sim objects) tree
     */
    private SieVariableTree varTree;

    /**
     * Dialog for adding arrayed variables
     */
    private AddVariableDialog addVariableDialog;

    /**
     * The search panel for the variable tree
     */
    private SearchPanel searchPanel;

    /**
     * The selected variable list
     */
    private ListPanel selectedVarList;

    /**
     * The text field that contains the group name
     */
    private JTextField nameField;

    /**
     * The text field that contains the cycle frequency for recording
     */
    private NumberTextField cycleField;

    /**
     * The text field that contains the max file size for the group
     */
    private NumberTextField maxFileSizeField;

    private JComboBox<String> sizeUnitsBox;

    private JCheckBox unlimitedSizeBox;

    private JRadioButtonMenuItem DRAscii_item;
    private JRadioButtonMenuItem DRBinary_item;
    private JRadioButtonMenuItem DRHDF5_item;

    private JRadioButtonMenuItem DRBuffer_item;
    private JRadioButtonMenuItem DRNoBuffer_item;
    private JRadioButtonMenuItem DRRingBuffer_item;

    private JRadioButtonMenuItem DRAlways_item;
    private JRadioButtonMenuItem DRChanges_item;
    private JRadioButtonMenuItem DRStepChanges_item;

    // ========================================
    // Constructors
    // ========================================

    // ========================================
    //    Actions
    // ========================================
    @Action
    public void openDR() {
        File file = UIUtils.chooseOpenFile(null, null, "dr", getMainFrame());
        if (file != null) {
            openFile(file);
        }
    }

    @Action
    public void saveDR() {
        if (nameField.getText().trim().isEmpty()) {
            JOptionPane.showMessageDialog(
                    getMainFrame(), "A group name must be entered!", "Error", JOptionPane.ERROR_MESSAGE);
            return;
        } else if (nameField.getText().trim().contains(" ")) {
            JOptionPane.showMessageDialog(
                    getMainFrame(), "A group name can not have whitespace!", "Error", JOptionPane.ERROR_MESSAGE);
            return;
        }
        File file = UIUtils.chooseSaveFile(null, null, "dr", getMainFrame());
        if (file != null) {
            saveFile(file);
        }
    }

    @Action
    public void selectDRBinary() {
        format = "DRBinary";
        DRAscii_item.setSelected(false);
        DRBinary_item.setSelected(true);
        DRHDF5_item.setSelected(false);
    }

    @Action
    public void selectDRAscii() {
        format = "DRAscii";
        DRAscii_item.setSelected(true);
        DRBinary_item.setSelected(false);
        DRHDF5_item.setSelected(false);
    }

    @Action
    public void selectDRHDF5() {
        format = "DRHDF5";
        DRAscii_item.setSelected(false);
        DRBinary_item.setSelected(false);
        DRHDF5_item.setSelected(true);
    }

    @Action
    public void selectDRAlways() {
        frequency = "DR_Always";
        DRAlways_item.setSelected(true);
        DRChanges_item.setSelected(false);
        DRStepChanges_item.setSelected(false);
    }

    @Action
    public void selectDRChanges() {
        frequency = "DR_Changes";
        DRAlways_item.setSelected(false);
        DRChanges_item.setSelected(true);
        DRStepChanges_item.setSelected(false);
    }

    @Action
    public void selectDRStepChanges() {
        frequency = "DR_Changes_Step";
        DRAlways_item.setSelected(false);
        DRChanges_item.setSelected(false);
        DRStepChanges_item.setSelected(true);
    }

    @Action
    public void toggleSinglePrecision() {
        single_prec_only = singlePrecisionCheckBox.getState() ? "True" : "False";
    }

    @Action
    public void selectDRBuffer() {
        buffering = "DR_Buffer";
        DRBuffer_item.setSelected(true);
        DRNoBuffer_item.setSelected(false);
        DRRingBuffer_item.setSelected(false);
    }

    @Action
    public void selectDRNoBuffer() {
        buffering = "DR_No_Buffer";
        DRBuffer_item.setSelected(false);
        DRNoBuffer_item.setSelected(true);
        DRRingBuffer_item.setSelected(false);
    }

    @Action
    public void selectDRRingBuffer() {
        buffering = "DR_Ring_Buffer";
        DRBuffer_item.setSelected(false);
        DRNoBuffer_item.setSelected(false);
        DRRingBuffer_item.setSelected(true);
    }

    @Action
    public void selectDRThreadBuffer() {
        buffering = "DR_Thread_Buffer";
        DRBuffer_item.setSelected(false);
        DRNoBuffer_item.setSelected(false);
        DRRingBuffer_item.setSelected(false);
    }

    @Action
    public void removeSelected() {
        for (Object value : selectedVarList.getSelectedData()) {
            variables.remove(value);
        }
        selectedVarList.removeSelectedData();
    }

    @Action
    public void removeAll() {
        selectedVarList.removeAllData();
        variables.clear();
    }

    @Action
    public void addVariables() {
        for (SieTemplate thisValue : searchPanel.getSelectedValues()) {
            addVariable(thisValue.toString());
        }
    }

    // ========================================
    // Set/Get methods
    // ========================================

    // ========================================
    // Methods
    // ========================================

    /**
     * Main method for this application.
     *
     * @param args command line arguments
     */
    public static void main(String[] args) {
        Application.launch(DreApplication.class, args);
    }

    /**
     * Makes initialization as needed. This is called before startup().
     *
     * @see #startup
     */
    @Override
    protected void initialize(String[] args) {
        super.initialize(args);
        File resourceFile = null;
        if (sieResourcePath == null) {
            resourceFile = new File(resourceMap.getString("sie.resource.file"));
        } else {
            resourceFile = new File(sieResourcePath);
        }
        if (!resourceFile.exists()) {
            System.out.println(resourceFile.getName() + " file does not exist. Exit!!!");
            System.exit(0);
        }

        try {
            rootTemplates = SieResourceDomParser.parse(new InputSource(new FileInputStream(resourceFile)));
        } catch (ParserConfigurationException | SAXException | IOException e) {
            e.printStackTrace();
        }

        treePopup = new JPopupMenu();

        varTree = new SieVariableTree();
        varTree.setRootInstances(rootTemplates);

        varTree.setShowsRootHandles(true);
    }

    /**
     * Starts building GUI. This is called after initialize.
     * Once startup() is done, ready() is called.
     *
     * @see #initialize
     * @see #ready
     */
    @Override
    protected void startup() {
        super.startup();

        addVariableDialog = new AddVariableDialog();

        View view = getMainView();
        view.setComponent(createMainPanel());
        view.setMenuBar(createMenuBar());
        view.setToolBar(createToolBar());
        getMainFrame().setMinimumSize(getMainFrame().getPreferredSize());
        show(view);
    }

    /**
     * Creates the main panel. This is required by TrickApplication.
     *
     * @return a {@link JComponent} as the main panel.
     */
    @Override
    protected JComponent createMainPanel() {
        JSplitPane splitPane = new JSplitPane(JSplitPane.VERTICAL_SPLIT);
        JSplitPane treeSplitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT);

        searchPanel = new SearchPanel();

        searchPanel.setAction(actionMap.get("addVariables"));

        searchPanel.setRootTemplates(rootTemplates);

        treeSplitPane.add(UIUtils.createSearchableTitledPanel("Variables", varTree, null));
        treeSplitPane.add(searchPanel);

        splitPane.add(treeSplitPane);
        splitPane.add(UIUtils.createSearchableTitledPanel("Selected Variables", createSelectedVariablesPanel(), null));

        // create a mouse listener and add to tree
        TreeMouseListener mouser = new TreeMouseListener();
        varTree.addMouseListener(mouser);

        return splitPane;
    }

    /**
     * Helper method for creating the variables tab.
     */
    private JComponent createSelectedVariablesPanel() {
        JPanel panel = new JPanel();
        panel.setLayout(new BorderLayout());
        panel.add(new JSeparator(), BorderLayout.NORTH);
        selectedVarList = new ListPanel();
        String[] popupMenuActions = {"removeSelected", "removeAll"};
        selectedVarList.setPopup(createPopupMenu(popupMenuActions), 0);
        panel.add(selectedVarList, BorderLayout.CENTER);
        return panel;
    }

    /**
     * Create the JMenuBar for this application.
     */
    @Override
    protected JMenuBar createMenuBar() {
        JMenuBar menuBar = super.createMenuBar();
        JMenu menu = menuBar.getMenu(0);
        menu.add(new JSeparator(), 0);
        menu.add(new JMenuItem(getAction("saveDR")), 0);
        menu.add(new JMenuItem(getAction("openDR")), 0);

        menuBar.add(createOptionsMenu(), 1);

        return menuBar;
    }

    /**
     * Helper method for creating Options menu.
     */
    private JMenu createOptionsMenu() {
        JMenu optionsMenu = new JMenu();
        optionsMenu.setName("optionsMenu");

        optionsMenu.add(new JLabel("Format		"));

        DRBinary_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRBinary_item);
        DRBinary_item.setAction(getAction("selectDRBinary"));

        DRAscii_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRAscii_item);
        DRAscii_item.setAction(getAction("selectDRAscii"));

        DRHDF5_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRHDF5_item);
        DRHDF5_item.setAction(getAction("selectDRHDF5"));

        selectDRBinary(); // by default, DR_Binary
        optionsMenu.addSeparator();

        optionsMenu.add(new JLabel("Freq"));

        DRAlways_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRAlways_item);
        DRAlways_item.setAction(getAction("selectDRAlways"));

        DRChanges_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRChanges_item);
        DRChanges_item.setAction(getAction("selectDRChanges"));

        DRStepChanges_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRStepChanges_item);
        DRStepChanges_item.setAction(getAction("selectDRStepChanges"));

        selectDRAlways(); // by default, DR_Always

        optionsMenu.addSeparator();

        singlePrecisionCheckBox = new JCheckBoxMenuItem(getAction("toggleSinglePrecision"));
        toggleSinglePrecision();

        optionsMenu.add(singlePrecisionCheckBox);
        optionsMenu.addSeparator();

        optionsMenu.add(new JXLabel("Buffering"));

        DRBuffer_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRBuffer_item);
        DRBuffer_item.setAction(getAction("selectDRBuffer"));

        DRNoBuffer_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRNoBuffer_item);
        DRNoBuffer_item.setAction(getAction("selectDRNoBuffer"));

        DRRingBuffer_item = new JRadioButtonMenuItem();
        optionsMenu.add(DRRingBuffer_item);
        DRRingBuffer_item.setAction(getAction("selectDRRingBuffer"));

        selectDRBuffer();

        return optionsMenu;
    }

    /**
     * Creates the tool bar for the application.
     *
     * @return a {@link JToolBar} for the application.
     */
    @Override
    protected JToolBar createToolBar() {

        JToolBar toolBar = new JToolBar();

        // add buttons
        String[] toolbarActionNames = {"openDR", "saveDR"};
        for (String actionName : toolbarActionNames) {
            if (actionName.equals("---")) {
                toolBar.addSeparator();
            } else {
                toolBar.add(createButton(actionName, false));
            }
        }

        nameFieldInit();
        cycleFieldInit();
        maxFileSizeFieldInit();
        sizeUnitsBoxInit();
        unlimitedSizeBoxInit();

        toolBar.addSeparator();
        toolBar.add(new JLabel("DR Name (NO SPACE):  "));
        toolBar.add(nameField);
        toolBar.add(Box.createHorizontalStrut(10));
        toolBar.add(new JLabel("DR Cycle:  "));
        toolBar.add(cycleField);
        toolBar.addSeparator();
        toolBar.add(new JLabel(" Max File Size: "));
        toolBar.add(maxFileSizeField);
        toolBar.add(sizeUnitsBox);
        toolBar.addSeparator();
        toolBar.add(unlimitedSizeBox);
        toolBar.setSize(toolBar.getPreferredSize());
        toolBar.addSeparator();

        return toolBar;
    }

    private void nameFieldInit() {
        nameField = new JTextField(15);
        nameField.setMinimumSize(nameField.getPreferredSize());
        nameField.setPreferredSize(nameField.getPreferredSize());
        nameField.setMaximumSize(nameField.getPreferredSize());
    }

    private void cycleFieldInit() {
        cycleField = new NumberTextField("0.1", 5);
        cycleField.setMinimumSize(cycleField.getPreferredSize());
    }

    private void maxFileSizeFieldInit() {
        maxFileSizeField = new NumberTextField("1", 10);
        maxFileSizeField.setMinimumSize((maxFileSizeField.getPreferredSize()));
    }

    private void sizeUnitsBoxInit() {
        String[] units = {"B", "KiB", "MiB", "GiB"};
        sizeUnitsBox = new JComboBox<>(units);
        sizeUnitsBox.setSelectedItem(sizeUnitsBox.getItemAt(3));
    }

    private void unlimitedSizeBoxInit() {
        unlimitedSizeBox = new JCheckBox("Unlimited File Size", false);
        unlimitedSizeBox.addActionListener(e -> updateUnlimited());
    }

    /**
     * routine to read the Format from the opened file.
     *
     * @param string String the string read in from the opened file.
     */
    private void readFormat(String string) {
        if (string.contains("DRBinary")) {
            selectDRBinary();
        } else if (string.contains("DRAscii")) {
            selectDRAscii();
        } else if (string.contains("DRHDF5")) {
            selectDRHDF5();
        } else {
            System.out.println("Format Type is not recognized, defaulting to DR_Binary");
            selectDRBinary();
        }
    }

    /**
     * routine to read the Max File Size from the opened file.
     *
     * @param subs String the string read in from the opened file.
     */
    private void readFileSize(String subs) {
        String[] parts = subs.split("\\*", 2);
        String quantity = parts[0].trim();
        maxFileSizeField.setText(quantity);
        if ("0".equals(quantity)) {
            unlimitedSizeBox.setSelected(true);
            updateUnlimited();
        } else {
            unlimitedSizeBox.setSelected(false);
            maxFileSizeField.setEnabled(true);
            sizeUnitsBox.setEnabled(true);
        }
        if (parts.length > 1) {
            switch (parts[1].trim()) {
                case "1024":
                    sizeUnitsBox.setSelectedItem("KiB");
                    break;
                case "1048576":
                    sizeUnitsBox.setSelectedItem("MiB");
                    break;
                case "1073741824":
                    sizeUnitsBox.setSelectedItem("GiB");
                    break;
            }
        } else {
            sizeUnitsBox.setSelectedItem("B");
        }
    }

    /**
     * helper method to update GUI after unlimited file size is checked.
     */
    private static String previousFileSize;

    private static int previousUnitIndex;

    private void updateUnlimited() {
        if (unlimitedSizeBox.isSelected()) {
            previousFileSize = maxFileSizeField.getText();
            previousUnitIndex = sizeUnitsBox.getSelectedIndex();
            maxFileSizeField.setText("0");
            maxFileSizeField.setEnabled(false);
            sizeUnitsBox.setSelectedIndex(0);
            sizeUnitsBox.setEnabled(false);
        } else {
            maxFileSizeField.setEnabled(true);
            sizeUnitsBox.setEnabled(true);
            maxFileSizeField.setText(previousFileSize);
            sizeUnitsBox.setSelectedIndex(previousUnitIndex);
        }
    }

    /**
     * Parsed representation of a DR file.
     * Used by {@link #parseDrContent} and {@link #buildDrContent}.
     */
    static class DrFileData {
        String format = "DRBinary";
        String name = "";
        String frequency = "DR_Always";
        String cycle = "0.1";
        String singlePrecOnly = "False";
        final List<String> variables = new ArrayList<>();
        String buffering = "DR_Buffer";
        String maxFileSizeRaw = "0";
    }

    /**
     * Parses the text content of a DR file and returns the extracted configuration.
     * Supports both the old (global DR_GROUP_ID / drg[DR_GROUP_ID]) format and the new
     * (dr_group = trick.DRFormat("name")) format.
     */
    static DrFileData parseDrContent(String content) {
        DrFileData data = new DrFileData();
        Pattern newFormatDecl = Pattern.compile("(\\w+)\\s*=\\s*trick\\.(DRBinary|DRAscii|DRHDF5)\\(\"(.+)\"\\)");
        String drGroupVarName = null;

        for (String line : content.split("\n")) {
            Matcher m = newFormatDecl.matcher(line);
            if (m.find()) {
                // New format declaration: "dr_group = trick.DRBinary("name")"
                drGroupVarName = m.group(1);
                data.format = m.group(2);
                data.name = m.group(3);
            } else if (line.contains("append")) {
                // Old format declaration: "drg.append(trick.DRBinary("name"))"
                String[] seg = line.split("\"");
                if (seg.length > 1) data.name = seg[1];
                if (line.contains("DRBinary")) data.format = "DRBinary";
                else if (line.contains("DRAscii")) data.format = "DRAscii";
                else if (line.contains("DRHDF5")) data.format = "DRHDF5";
            } else if (line.contains("add_data_record_group")) {
                if (line.contains("DR_No_Buffer")) data.buffering = "DR_No_Buffer";
                else if (line.contains("DR_Ring_Buffer")) data.buffering = "DR_Ring_Buffer";
                else if (line.contains("DR_Thread_Buffer")) data.buffering = "DR_Thread_Buffer";
                else if (line.contains("DR_Buffer")) data.buffering = "DR_Buffer";
            } else if ((drGroupVarName != null && line.trim().startsWith(drGroupVarName + "."))
                    || line.contains("drg[DR_GROUP_ID]")) {
                int indx = line.indexOf("(");
                int len = line.length();
                if (indx < 0) continue;
                if (line.contains("set_freq")) {
                    if (line.contains("DR_Always")) data.frequency = "DR_Always";
                    else if (line.contains("DR_Changes_Step")) data.frequency = "DR_Changes_Step";
                    else if (line.contains("DR_Changes")) data.frequency = "DR_Changes";
                } else if (line.contains("set_cycle")) {
                    data.cycle = line.substring(indx + 1, len - 1).trim();
                } else if (line.contains("add_variable")) {
                    data.variables.add(line.substring(indx + 2, len - 2));
                } else if (line.contains("set_single_prec_only")) {
                    data.singlePrecOnly = line.substring(indx + 1, len - 1).trim();
                } else if (line.contains("set_max_file_size")) {
                    int closeIdx = line.indexOf(")");
                    if (closeIdx > indx)
                        data.maxFileSizeRaw = line.substring(indx + 1, closeIdx).trim();
                }
            }
        }
        return data;
    }

    /**
     * routine to read the contents of the opened file
     *
     * @param file File the name of the file to open.
     */
    private void openFile(File file) {
        try {
            variables.clear();
            selectedVarList.removeAllData();

            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                for (String line = reader.readLine(); line != null; line = reader.readLine()) {
                    sb.append(line).append("\n");
                }
            }

            DrFileData data = parseDrContent(sb.toString());

            readFormat(data.format);
            nameField.setText(data.name);

            if ("DR_Always".equals(data.frequency)) selectDRAlways();
            else if ("DR_Changes_Step".equals(data.frequency)) selectDRStepChanges();
            else if ("DR_Changes".equals(data.frequency)) selectDRChanges();
            else {
                System.out.println("Frequency Type is not recognized, defaulting to DR_Always");
                selectDRAlways();
            }

            cycleField.setText(data.cycle);
            singlePrecisionCheckBox.setState("True".equals(data.singlePrecOnly));

            for (String v : data.variables) {
                selectedVarList.addData(v);
                variables.add(v);
            }

            if ("DR_No_Buffer".equals(data.buffering)) selectDRNoBuffer();
            else if ("DR_Ring_Buffer".equals(data.buffering)) selectDRRingBuffer();
            else if ("DR_Thread_Buffer".equals(data.buffering)) selectDRThreadBuffer();
            else selectDRBuffer();

            readFileSize(data.maxFileSizeRaw);

        } catch (Exception e) {
            JOptionPane.showMessageDialog(
                    getMainFrame(), e.toString(), "Error Reading File", JOptionPane.ERROR_MESSAGE);
        }
    }

    /**
     * Builds the text content of a DR file using the Trick 19 format.
     * Package-private for testing.
     *
     * @param format           recording format class name (e.g. "DRBinary")
     * @param name             group name
     * @param frequency        frequency constant (e.g. "DR_Always")
     * @param cycle            cycle time as a string (e.g. "0.1")
     * @param singlePrecOnly   "True" or "False"
     * @param variables        list of variable name strings
     * @param maxFileSizeValue numeric part of the max-file-size (e.g. "1")
     * @param sizeUnit         size unit string: "B", "KiB", "MiB", or "GiB"
     * @param buffering        buffering constant (e.g. "DR_Buffer")
     * @return the complete DR file text
     */
    static String buildDrContent(
            String format,
            String name,
            String frequency,
            String cycle,
            String singlePrecOnly,
            List<String> variables,
            String maxFileSizeValue,
            String sizeUnit,
            String buffering) {
        StringBuilder sb = new StringBuilder();
        sb.append("dr_group = trick.").append(format).append("(\"").append(name).append("\")\n");
        sb.append("dr_group.set_freq(trick.").append(frequency).append(")\n");
        sb.append("dr_group.set_cycle(").append(cycle).append(")\n");
        sb.append("dr_group.set_single_prec_only(").append(singlePrecOnly).append(")\n");
        for (String variable : variables) {
            sb.append("dr_group.add_variable(\"").append(variable).append("\")\n");
        }
        sb.append("dr_group.set_max_file_size(").append(maxFileSizeValue).append(getMultiplier(sizeUnit));
        sb.append("trick.add_data_record_group(dr_group, trick.")
                .append(buffering)
                .append(")\n");
        sb.append("dr_group.thisown = 0\n");
        return sb.toString();
    }

    /**
     * routine to write the saved options for data recording to a file.
     *
     * @param file File the name of the file to save
     */
    private void saveFile(File file) {
        try {
            String content = buildDrContent(
                    format,
                    nameField.getText().trim(),
                    frequency,
                    cycleField.getText(),
                    single_prec_only,
                    new ArrayList<>(variables),
                    maxFileSizeField.getText().trim(),
                    (String) sizeUnitsBox.getSelectedItem(),
                    buffering);
            try (BufferedWriter writer = new BufferedWriter(new FileWriter(file))) {
                writer.write(content);
            }
        } catch (Exception e) {
            JOptionPane.showMessageDialog(getMainFrame(), e.toString(), "Error Saving File", JOptionPane.ERROR_MESSAGE);
        }
    }

    /**
     * Returns the file-size multiplier suffix (including closing paren and newline)
     * for use in set_max_file_size lines.
     */
    static String getMultiplier(String unit) {
        switch (unit) {
            case "KiB":
                return " * 1024) # multiply converts KiB to B --Dr. Dre\n";
            case "MiB":
                return " * 1048576) # multiply converts MiB to B --Dr. Dre\n";
            case "GiB":
                return " * 1073741824) # multiply converts GiB to B --Dr. Dre\n";
            default:
                return ")\n";
        }
    }

    /**
     * Add the given variable name to DreApplication::variables.
     */
    private void addVariable(String variable_name) {
        variables.add(variable_name);
        selectedVarList.addData(variable_name);
    }

    /**
     * Add the given list of variable names to DreApplication::variables.
     */
    protected void addVariables(List<String> variable_names) {
        for (String name : variable_names) {
            addVariable(name);
        }
    }

    /**
     * Expand index ranges in an arrayed variable to a list of individual array elements.
     */
    protected List<String> getVariables(String variable_name) throws InvalidVariableNameException {

        validateVariable(variable_name);
        /* Remove all white space in the variable_name string. */
        variable_name = variable_name.replaceAll("\\s", "");
        /* Split the variable_name into segments, delimited by periods. */
        String[] segments = variable_name.split("\\.");

        // The root of the variable name is the first segment minus brackets, and anything in between them.
        String variable_name_root = segments[0].replaceFirst("\\[.*\\]", "");

        //  Get the extents of each dimension in the first segment.
        List<String> dimensions = new ArrayList<>();
        Matcher matcher = Pattern.compile("(?<=\\[).*?(?=\\])").matcher(segments[0]);
        while (matcher.find()) {
            dimensions.add(matcher.group());
        }
        // Look up the SieTemplate (the data structure that contains the data-type information)
        // that goes with the variable_name_root.
        SieTemplate template = null;
        if (rootTemplates != null) {
            for (SieTemplate simObject : rootTemplates) {
                if (simObject.parameter.equals(variable_name_root)) {
                    template = simObject;
                    break;
                }
            }
        }
        // In case this variable is, or contains an array,
        // call getVariables(template, segments, ...) to expand it into its elements.
        return getVariables(template, segments, 0, dimensions, variable_name_root);
    }

    /**
     * Expand index ranges in an arrayed variable to a list of individual array elements.
     */
    List<String> getVariables(
            SieTemplate template, String[] segments, int segment_index, List<String> dimensions, String name) {

        List<String> variables = new ArrayList<>();

        if (dimensions == null) {
            /* We haven't yet parsed the current segment for dimensions, so we need to. */
            /* Get the name in the current segment, minus anything enclosed in square brackets. */
            String trimmedName = segments[segment_index].replaceFirst("\\[.*\\]", "");
            dimensions = new ArrayList<>();
            /* Create a Matcher for the dimension-extents enclosed in square brackets, in the current segment. */
            Matcher matcher = Pattern.compile("(?<=\\[).*?(?=\\])").matcher(segments[segment_index]);
            /* Find, and add each of the dimension-extents to the dimensions ArrayList. */
            while (matcher.find()) {
                dimensions.add(matcher.group());
            }
            /* Get the SieTemplate (i.e., the data-type information) for the current segment. */
            if (template != null) {
                for (SieTemplate child : template.children) {
                    if (child.parameter.equals(trimmedName)) {
                        template = child;
                        break;
                    }
                }
            }
            /* Recursive call . */
            variables.addAll(getVariables(template, segments, segment_index, dimensions, name + "." + trimmedName));
        } else if (!dimensions.isEmpty()) {
            /* We've already checked for dimensions (above). */
            /* Get/remove the first dimension-index string (there may be more than one).
            A dimension-index string form is #, or #-# (a range). */
            String value = dimensions.remove(0);
            /* Check whether the dimensions represent a range. */
            int location = value.indexOf('-');

            if (location > -1) {
                /* The dimension string contains '-', and therefore represents a range of indices. */

                /* Get the first (probably lower) index of the range. */
                int first = Integer.parseInt(value.substring(0, location));
                /* Get the second (probably upper) index of the range. */
                int last = Integer.parseInt(value.substring(location + 1));

                /* Create multiple, singly indexed variables for each of the array indices in the range. */
                boolean reverse = first > last;
                for (int i = first; reverse ? (i >= last) : (i <= last); i += reverse ? -1 : 1) {
                    variables.addAll(
                            /* In case this array variable element is itself an array, recursively call
                            getVariables() to expand it into its elements. */
                            getVariables(
                                    template,
                                    segments,
                                    segment_index,
                                    new ArrayList<>(dimensions),
                                    name + "[" + i + "]"));
                }
            } else {
                /* The dimension string doesn't contain '-', and therefore represents a single array index. */
                variables.addAll(
                        /* In case this array variable element is itself an array, recursively call
                        getVariables() to expand it into its elements.*/
                        getVariables(
                                template,
                                segments,
                                segment_index,
                                dimensions,
                                name + "[" + Integer.parseInt(value) + "]"));
            }
        } else if (segment_index == segments.length - 1) {
            /* The dimensions are empty, and segment-index points to the last segment,
            so we are done expanding this variable, so just add it to the variables array. */
            variables.add(name);
        } else {
            /* We've checked the current segment for dimensions, and they are empty.
            This isn't the last segment, so move on to the next segment. */
            variables.addAll(getVariables(template, segments, segment_index + 1, null, name));
        }
        return variables;
    }

    /**
     * gets a message describing the syntax error
     *
     * @param text the text containing the error
     * @param matcher the matcher containing the error
     *
     * @return a description of the error
     */
    String getMessage(String text, Matcher matcher) {
        int start = matcher.end() - 6;
        int end = matcher.end() + 5;
        start = start < 0 ? 0 : start;
        end = end > text.length() ? text.length() : end;
        return text.substring(start, end);
    }

    /**
     * checks the validity of the variable name
     *
     * @param name the name in question
     * @throws InvalidVariableNameException InvalidVariableNameException
     */
    protected void validateVariable(String name) throws InvalidVariableNameException {
        name = name.replaceAll("\\s", "");

        if (name.isEmpty()) {
            throw new InvalidVariableNameException("Variable names may not be empty.");
        }

        Matcher matcher = Pattern.compile("^(?![a-zA-Z_])").matcher(name);
        if (matcher.find()) {
            throw new InvalidVariableNameException(
                    "Variable names must start with a letter\n(a-z, A-Z) or an underscore (_).\n\n"
                            + getMessage(name, matcher));
        }

        String reducedText = name.replaceAll("\\[.*?\\]|\\.(?!$)", "");
        matcher = Pattern.compile("[^a-zA-Z0-9_:]").matcher(reducedText);
        if (matcher.find()) {
            throw new InvalidVariableNameException("Variable names may only include alphanumeric\n"
                    + "characters (a-z, A-Z, 0-9), underscores (_), and colons (:).\n\n"
                    + getMessage(reducedText, matcher));
        }

        matcher = Pattern.compile("(?<![\\w\\]])\\[|\\](?!(?:\\[|\\.|$))").matcher(name);
        if (matcher.find()) {
            throw new InvalidVariableNameException(
                    "Indices may only appear at the end of members.\n\n" + getMessage(name, matcher));
        }

        matcher = Pattern.compile("\\[(?!\\d+(?:-\\d+)?\\])").matcher(name);
        if (matcher.find()) {
            throw new InvalidVariableNameException(
                    "Indices may only be of the form [integer] or [integer-integer].\n\n" + getMessage(name, matcher));
        }
    }

    // ========================================
    //    Inner classes
    // ========================================

    /**
     * allows the user to specify the indices of each variable to add
     */
    class AddVariableDialog extends JDialog {

        /** the northern panel */
        JXPanel northPanel = new JXPanel(new GridLayout(0, 1));

        /** regular expression for finding indices */
        Pattern pattern = Pattern.compile("(?<=\\[)\\d+(?=\\])");

        /** the ok action */
        final AbstractAction okAction = new AbstractAction("OK") {
            public void actionPerformed(ActionEvent actionEvent) {
                try {
                    ArrayList<String> variables = new ArrayList<>();
                    for (Component component : northPanel.getComponents()) {
                        if (component instanceof VariablePanel) {
                            variables.addAll(((VariablePanel) component).constructVariables());
                        }
                    }
                    addVariables(variables);
                    setVisible(false);
                } catch (InvalidVariableNameException invalidVariableNameException) {
                    JOptionPane.showMessageDialog(
                            getMainFrame(),
                            invalidVariableNameException.toString(),
                            "Invalid Variable Name",
                            JOptionPane.ERROR_MESSAGE);
                }
            }
        };

        /** the ok button */
        JXButton okButton = new JXButton(okAction);

        /**
         * constructor
         */
        public AddVariableDialog() {
            super(getMainFrame(), "Specify Indices", true);

            okAction.putValue(AbstractAction.SHORT_DESCRIPTION, "Add variables.");
            okAction.putValue(AbstractAction.MNEMONIC_KEY, KeyEvent.VK_O);

            final AbstractAction cancelAction = new AbstractAction("Cancel") {
                public void actionPerformed(ActionEvent e) {
                    setVisible(false);
                }
            };
            cancelAction.putValue(AbstractAction.SHORT_DESCRIPTION, "Cancel variable addition.");
            cancelAction.putValue(AbstractAction.MNEMONIC_KEY, KeyEvent.VK_C);

            JPanel viewport = new JPanel(new BorderLayout());
            viewport.add(northPanel, BorderLayout.NORTH);

            JScrollPane scrollPane = new JScrollPane();
            scrollPane.setViewportView(viewport);

            JXPanel buttonPanel = new JXPanel(new GridLayout(1, 4));
            buttonPanel.add(Box.createHorizontalGlue());
            buttonPanel.add(okButton);
            buttonPanel.add(new JXButton(cancelAction));
            buttonPanel.add(Box.createHorizontalGlue());

            JXPanel southPanel = new JXPanel(new BorderLayout());
            southPanel.add(buttonPanel, BorderLayout.SOUTH);

            JXPanel contentPane = new JXPanel(new BorderLayout());
            contentPane.add(scrollPane, BorderLayout.CENTER);
            contentPane.add(southPanel, BorderLayout.SOUTH);
            setContentPane(contentPane);

            JRootPane rootPane = getRootPane();
            rootPane.getInputMap(JComponent.WHEN_IN_FOCUSED_WINDOW)
                    .put(KeyStroke.getKeyStroke(KeyEvent.VK_ESCAPE, 0), "AddVariableDialog.cancel");
            rootPane.getActionMap().put("AddVariableDialog.cancel", cancelAction);
            rootPane.setDefaultButton(okButton);
        }

        /**
         * launches the dialog with the <code>pendingVariables</code>
         *
         * @param pendingVariables the variables awaiting addition
         */
        public void launch(List<String> pendingVariables) {
            for (String variable_name : pendingVariables) {
                // If any variables are indexable, launch the dialog.
                if (pattern.matcher(variable_name).find()) {
                    northPanel.removeAll();
                    for (String var : pendingVariables) {
                        northPanel.add(new VariablePanel(var));
                    }
                    pack();
                    setLocationRelativeTo(getMainFrame());
                    getRootPane().getDefaultButton().requestFocusInWindow();
                    setVisible(true);
                    return;
                }
            }

            // No indexable variables, just add them all.
            addVariables(pendingVariables);
        }

        /**
         * presents a single variable
         */
        class VariablePanel extends JXPanel {

            /** the variable */
            String variable_name;

            /** a matcher for finding indices */
            Matcher matcher;

            /** the segments of the variable's name */
            String[] segments;

            /** the index specifications */
            ArrayList<JComponent> indices = new ArrayList<>();

            /**
             * constructor
             *
             * @param variable the variable to add
             */
            public VariablePanel(String variable_name) {
                super(new GridBagLayout());
                this.variable_name = variable_name;
                matcher = pattern.matcher(variable_name);

                AbstractAction removeAction = new AbstractAction("Remove") {
                    public void actionPerformed(ActionEvent event) {
                        northPanel.remove(VariablePanel.this);
                        if (northPanel.getComponentCount() == 0) {
                            AddVariableDialog.this.setVisible(false);
                        } else {
                            northPanel.revalidate();
                        }
                    }
                };
                removeAction.putValue(AbstractAction.SHORT_DESCRIPTION, "Cancel addition of this variable.");
                add(new JXButton(removeAction));
                add(Box.createHorizontalStrut(5));

                segments = pattern.split(variable_name);
                while (matcher.find()) {
                    int arraySize = Integer.parseInt(matcher.group());
                    indices.add(arraySize == 0 ? new IndexTextField() : new DoubleComboBox(arraySize));
                }

                add(new JXLabel(segments[0]));
                for (int i = 0; i < indices.size(); ) {
                    add(indices.get(i));
                    final String string = segments[++i];
                    add(new JXLabel(string));
                }

                GridBagConstraints gbc = new GridBagConstraints();
                gbc.weightx = 1;
                add(Box.createHorizontalGlue(), gbc);
            }

            /**
             * Constructs the fully qualified name of the variable
             *
             * @return the variable's name
             */
            String constructName() {
                StringBuilder name = new StringBuilder();
                for (int i = 0; i < segments.length; ++i) {
                    name.append(segments[i]);
                    if (i < indices.size()) {
                        name.append(indices.get(i));
                    }
                }
                return name.toString();
            }

            /**
             * Returns the variables, with indices expanded, represented by this panel
             *
             * @param all variables represented by this panel
             */
            public Collection<String> constructVariables() throws InvalidVariableNameException {
                return getVariables(constructName()); /* getVariables#1 */
            }
        }
    }

    /**
     * Used in the constructor for Variable Panel.
     * Allows the user to specifiy an index range for pointers
     */
    class IndexTextField extends JXTextField {

        public IndexTextField() {
            setText("0-0");
            setColumns(4);
            setHorizontalAlignment(CENTER);
        }

        @Override
        public String toString() {
            return getText();
        }
    }

    /**
     * Using an inner class to define MouseListener to help organize code better.
     * The goal of this class is to handle mouse calls and forward them
     * to the interested parties.
     */
    private class TreeMouseListener extends MouseAdapter {

        // ========================================
        //    MouseListener methods
        // ========================================

        /**
         * Invoked when the mouse button has been clicked (pressed
         * and released) on a component.
         *
         * @param e MouseEvent sent from system.
         */
        @Override
        public void mouseClicked(MouseEvent e) {
            SieTemplate clickedNode = null;
            if (UIUtils.isDoubleClick(e) || UIUtils.isRightMouseClick(e)) {
                TreePath clickedPath = varTree.getClosestPathForLocation(e.getX(), e.getY());

                clickedNode = (SieTemplate) clickedPath.getLastPathComponent();

                if (UIUtils.isRightMouseClick(e)) {
                    if (clickedNode != null && clickedNode.isTrickManaged()) {
                        if (treePopup.getComponentCount() > 0) {
                            treePopup.removeAll();
                        }

                        JMenuItem firstItem = new JMenuItem(SieTreeModel.getPathName(clickedPath) + clickedNode);
                        if (varTree.getModel().isLeaf(clickedNode) && clickedNode.isTrickManaged()) {
                            firstItem.addActionListener(e2 -> addVariable(e2.getActionCommand()));
                            treePopup.add(firstItem);
                        } else {
                            treePopup.add(new JLabel("    " + SieTreeModel.getPathName(clickedPath) + clickedNode));
                        }

                        treePopup.addSeparator();

                        if (clickedNode.enumeration != null) {
                            JMenu subMenu = new JMenu("Type: " + clickedNode.typeName);
                            for (final Object eachLabel : clickedNode.enumeration.pairs.keySet()) {
                                subMenu.add((String) eachLabel);
                            }
                            treePopup.add(subMenu);
                        } else {
                            treePopup.add("Type: " + clickedNode.typeName);
                        }
                        treePopup.add("Units: " + clickedNode.units);

                        if (!treePopup.isVisible()) {
                            treePopup.show(e.getComponent(), e.getX(), e.getY());
                        }
                    }
                } else if (clickedNode != null
                        && varTree.getModel().isLeaf(clickedNode)
                        && clickedNode.isTrickManaged()) {
                    ArrayList<String> pendingVariables = new ArrayList<>();
                    pendingVariables.add(SieTreeModel.getPathName(clickedPath) + clickedNode);
                    addVariableDialog.launch(pendingVariables);
                }
            }

            if (!UIUtils.isRightMouseClick(e)) {
                if (treePopup.isVisible()) {
                    treePopup.setVisible(false);
                }
            }
        }
    }

    /** exception thrown for poorly formed variable names */
    class InvalidVariableNameException extends Exception {
        public InvalidVariableNameException(String description) {
            super(description);
        }
    }
}
