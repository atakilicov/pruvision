package pruvision.vpbuilder;

import java.awt.Point;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.vp.plugin.ApplicationManager;
import com.vp.plugin.DiagramManager;
import com.vp.plugin.VPPlugin;
import com.vp.plugin.VPPluginCommandLineSupport;
import com.vp.plugin.VPPluginInfo;
import com.vp.plugin.diagram.IDiagramElement;
import com.vp.plugin.diagram.IDiagramUIModel;
import com.vp.plugin.diagram.IInteractionDiagramUIModel;
import com.vp.plugin.diagram.IShapeUIModel;
import com.vp.plugin.diagram.shape.IClassUIModel;
import com.vp.plugin.model.IActivity;
import com.vp.plugin.model.IActor;
import com.vp.plugin.model.IAnchor;
import com.vp.plugin.model.IAssociation;
import com.vp.plugin.model.IAssociationEnd;
import com.vp.plugin.model.IAttribute;
import com.vp.plugin.model.IClass;
import com.vp.plugin.model.IDependency;
import com.vp.plugin.model.ICombinedFragment;
import com.vp.plugin.model.IEnumerationLiteral;
import com.vp.plugin.model.IFinalState2;
import com.vp.plugin.model.IFrame;
import com.vp.plugin.model.IGeneralization;
import com.vp.plugin.model.IInitialPseudoState;
import com.vp.plugin.model.IInteractionActor;
import com.vp.plugin.model.IInteractionConstraint;
import com.vp.plugin.model.IInteractionLifeLine;
import com.vp.plugin.model.IInteractionOperand;
import com.vp.plugin.model.IMessage;
import com.vp.plugin.model.IModelElement;
import com.vp.plugin.model.INOTE;
import com.vp.plugin.model.IOperation;
import com.vp.plugin.model.IPackage;
import com.vp.plugin.model.IRealization;
import com.vp.plugin.model.IParameter;
import com.vp.plugin.model.IState2;
import com.vp.plugin.model.ISystem;
import com.vp.plugin.model.ITransition2;
import com.vp.plugin.model.IUseCase;
import com.vp.plugin.model.factory.IModelElementFactory;

/**
 * Builds the PRUVISION UML model and its diagrams from a tab-separated spec
 * file (written by uml/tools/vpp_spec.py) and saves the project.
 *
 * Command line: Plugin -project EMPTY.vpp -pluginid pruvision.vpbuilder
 *               -pluginargs "SPEC_FILE OUTPUT.vpp"
 */
public class BuilderPlugin implements VPPlugin, VPPluginCommandLineSupport {

	private final IModelElementFactory f = IModelElementFactory.instance();
	private DiagramManager dm;

	private final Map<String, IModelElement> models = new HashMap<>();
	private final Map<String, IDiagramUIModel> diagrams = new HashMap<>();
	private final Map<String, IFrame> frames = new HashMap<>();
	// key: diagramId + "|" + modelId
	private final Map<String, IDiagramElement> shapes = new HashMap<>();

	@Override
	public void loaded(VPPluginInfo info) {
	}

	@Override
	public void unloaded() {
	}

	@Override
	public void invoke(String[] args) {
		try {
			dm = ApplicationManager.instance().getDiagramManager();
			File spec = new File(args[0]);
			File out = new File(args[1]);
			int n = 0;
			try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(spec), StandardCharsets.UTF_8))) {
				String line;
				while ((line = r.readLine()) != null) {
					n++;
					if (line.isEmpty() || line.startsWith("#")) {
						continue;
					}
					String[] c = line.split("\t", -1);
					for (int i = 0; i < c.length; i++) {
						c[i] = c[i].replace("\\n", "\n");
					}
					try {
						apply(c);
					} catch (Exception e) {
						System.out.println("[pruvision] line " + n + " failed: " + line);
						e.printStackTrace(System.out);
					}
				}
			}
			boolean ok = ApplicationManager.instance().getProjectManager().saveProjectAs(out);
			System.out.println("[pruvision] processed " + n + " lines, saved=" + ok + " -> " + out);
		} catch (Exception e) {
			e.printStackTrace(System.out);
		}
	}

	private void apply(String[] c) {
		switch (c[0]) {
		case "PKG": {
			IPackage p = f.createPackage();
			p.setName(c[2]);
			if (!c[3].isEmpty()) {
				((IPackage) models.get(c[3])).addChild(p);
			}
			models.put(c[1], p);
			break;
		}
		case "DIAGRAM": {
			IDiagramUIModel d = dm.createDiagram(c[2]);
			d.setName(c[3]);
			models.get(c[4]).addSubDiagram(d);
			diagrams.put(c[1], d);
			if (d instanceof IInteractionDiagramUIModel) {
				frames.put(c[1], ((IInteractionDiagramUIModel) d).getRootFrame(true));
			}
			break;
		}
		case "ACTOR": {
			IActor a = f.createActor();
			a.setName(c[2]);
			((IPackage) models.get(c[3])).addChild(a);
			models.put(c[1], a);
			break;
		}
		case "SYSTEM": {
			ISystem s = f.createSystem();
			s.setName(c[2]);
			((IPackage) models.get(c[3])).addChild(s);
			models.put(c[1], s);
			break;
		}
		case "UC": {
			IUseCase u = f.createUseCase();
			u.setName(c[2]);
			((ISystem) models.get(c[3])).addChild(u);
			models.put(c[1], u);
			break;
		}
		case "ENUM": {
			IClass e = f.createClass();
			e.setName(c[2]);
			e.addStereotype("enumeration");
			((IPackage) models.get(c[3])).addChild(e);
			if (!c[4].isEmpty()) {
				for (String lit : c[4].split(",")) {
					IEnumerationLiteral l = f.createEnumerationLiteral();
					l.setName(lit);
					e.addEnumerationLiteral(l);
				}
			}
			models.put(c[1], e);
			break;
		}
		case "DATATYPE": {
			IClass d = f.createClass();
			d.setName(c[2]);
			d.addStereotype("dataType");
			((IPackage) models.get(c[3])).addChild(d);
			models.put(c[1], d);
			break;
		}
		case "CLASS": {
			IClass k = f.createClass();
			k.setName(c[2]);
			k.setAbstract("1".equals(c[3]));
			((IPackage) models.get(c[4])).addChild(k);
			models.put(c[1], k);
			break;
		}
		case "ATTR": {
			IClass k = (IClass) models.get(c[1]);
			IAttribute a = f.createAttribute();
			a.setName(c[2]);
			setType(a, c[3]);
			a.setVisibility(IAttribute.VISIBILITY_PUBLIC);
			k.addAttribute(a);
			models.put(c[1] + "." + c[2], a);
			break;
		}
		case "OP": {
			IClass k = (IClass) models.get(c[1]);
			IOperation o = f.createOperation();
			o.setName(c[2]);
			o.setVisibility(IOperation.VISIBILITY_PUBLIC);
			if (!c[3].isEmpty()) {
				for (String p : c[3].split(",")) {
					String[] nt = p.split(":");
					IParameter prm = f.createParameter();
					prm.setName(nt[0]);
					if (nt.length > 1) {
						IModelElement t = models.get(nt[1]);
						if (t != null) {
							prm.setType(t);
						} else {
							prm.setType(nt[1]);
						}
					}
					o.addParameter(prm);
				}
			}
			k.addOperation(o);
			models.put(c[1] + "." + c[2] + "()", o);
			break;
		}
		case "GEN": {
			IGeneralization g = f.createGeneralization();
			g.setFrom(models.get(c[3]));
			g.setTo(models.get(c[2]));
			models.put(c[1], g);
			break;
		}
		case "ASSOC": {
			IAssociation a = f.createAssociation();
			a.setFrom(models.get(c[2]));
			a.setTo(models.get(c[4]));
			if (!c[6].isEmpty()) {
				a.setName(c[6]);
			}
			if (!c[3].isEmpty()) {
				((IAssociationEnd) a.getFromEnd()).setMultiplicity(c[3]);
			}
			if (!c[5].isEmpty()) {
				((IAssociationEnd) a.getToEnd()).setMultiplicity(c[5]);
			}
			if (c.length > 7 && !c[7].isEmpty()) {
				a.addStereotype(c[7]);
			}
			models.put(c[1], a);
			break;
		}
		case "ELEM": {
			// ELEM id kind name parent stereotype
			IModelElement e;
			switch (c[2]) {
			case "component":
				e = f.createComponent();
				break;
			case "node":
				e = f.createNode();
				break;
			case "artifact":
				e = f.createArtifact();
				break;
			case "interface":
				e = f.createInterface();
				break;
			case "package":
				e = f.createPackage();
				break;
			case "class":
				e = f.createClass();
				break;
			default:
				throw new IllegalArgumentException("unknown element kind " + c[2]);
			}
			e.setName(c[3]);
			if (!c[4].isEmpty()) {
				models.get(c[4]).addChild(e);
			}
			if (!c[5].isEmpty()) {
				e.addStereotype(c[5]);
			}
			models.put(c[1], e);
			break;
		}
		case "DEP": {
			// DEP id from to name stereotype
			IDependency d = f.createDependency();
			d.setFrom(models.get(c[2]));
			d.setTo(models.get(c[3]));
			if (!c[4].isEmpty()) {
				d.setName(c[4]);
			}
			if (!c[5].isEmpty()) {
				d.addStereotype(c[5]);
			}
			models.put(c[1], d);
			break;
		}
		case "REAL": {
			// REAL id from(implementation) to(abstraction)
			IRealization r = f.createRealization();
			r.setFrom(models.get(c[3]));
			r.setTo(models.get(c[2]));
			models.put(c[1], r);
			break;
		}
		case "SHAPE": {
			// SHAPE diagram model x y w h parentModel fit
			IDiagramUIModel d = diagrams.get(c[1]);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(d, models.get(c[2]));
			s.setBounds(i(c[3]), i(c[4]), i(c[5]), i(c[6]));
			if (!c[7].isEmpty()) {
				((IShapeUIModel) shapes.get(c[1] + "|" + c[7])).addChild(s);
			}
			s.setRequestResetCaption(true);
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "HIDE": {
			// HIDE diagram class attr1,attr2 op1,op2
			IClassUIModel s = (IClassUIModel) shapes.get(c[1] + "|" + c[2]);
			List<IAttribute> attrs = new ArrayList<>();
			for (String a : c[3].split(",")) {
				if (!a.isEmpty()) {
					attrs.add((IAttribute) models.get(c[2] + "." + a));
				}
			}
			List<IOperation> ops = new ArrayList<>();
			for (String o : c[4].split(",")) {
				if (!o.isEmpty()) {
					ops.add((IOperation) models.get(c[2] + "." + o + "()"));
				}
			}
			s.setShowAttributeType(IClassUIModel.ATTR_SHOW_TYPE_CUSTOMIZED);
			s.setHiddenAttributeModels(attrs.toArray(new IAttribute[0]));
			s.setShowOperationType(IClassUIModel.OP_SHOW_TYPE_CUSTOMIZED);
			s.setHiddenOperationModels(ops.toArray(new IOperation[0]));
			break;
		}
		case "CONN": {
			// CONN diagram relationship from to points
			IDiagramUIModel d = diagrams.get(c[1]);
			IDiagramElement from = shapes.get(c[1] + "|" + c[3]);
			IDiagramElement to = shapes.get(c[1] + "|" + c[4]);
			IDiagramElement conn = dm.createConnector(d, models.get(c[2]), from, to, points(c[5]));
			conn.setRequestResetCaption(true);
			shapes.put(c[1] + "|" + c[2], conn);
			break;
		}
		case "NOTE": {
			// NOTE diagram id text x y w h anchorModel
			INOTE note = f.createNOTE();
			note.setDescription(c[3]);
			models.put(c[2], note);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), note);
			s.setBounds(i(c[4]), i(c[5]), i(c[6]), i(c[7]));
			shapes.put(c[1] + "|" + c[2], s);
			if (!c[8].isEmpty()) {
				IAnchor an = f.createAnchor();
				an.setFrom(note);
				an.setTo(models.get(c[8]));
				dm.createConnector(diagrams.get(c[1]), an, s, shapes.get(c[1] + "|" + c[8]), null);
			}
			break;
		}
		case "LIFELINE": {
			// LIFELINE diagram id name kind x y w h
			IFrame frame = frames.get(c[1]);
			IModelElement ll;
			if ("actor".equals(c[4])) {
				IInteractionActor a = f.createInteractionActor();
				a.setName(c[3]);
				frame.addChild(a);
				ll = a;
			} else {
				IInteractionLifeLine l = f.createInteractionLifeLine();
				l.setName(c[3]);
				if ("database".equals(c[4])) {
					l.addStereotype("database");
				}
				frame.addChild(l);
				ll = l;
			}
			models.put(c[2], ll);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), ll);
			s.setBounds(i(c[5]), i(c[6]), i(c[7]), i(c[8]));
			s.resetCaption();
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "FRAG": {
			// FRAG diagram id operator parentOperand x y w h covered
			ICombinedFragment fr = f.createCombinedFragment();
			fr.setInteractionOperator(c[3]);
			if (c[4].isEmpty()) {
				frames.get(c[1]).addChild(fr);
			} else {
				((IInteractionOperand) models.get(c[4])).addChild(fr);
			}
			for (String ll : c[9].split(",")) {
				IModelElement l = models.get(ll);
				if (l instanceof IInteractionLifeLine) {
					fr.addCoveredLifeLine((IInteractionLifeLine) l);
				}
			}
			models.put(c[2], fr);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), fr);
			s.setBounds(i(c[5]), i(c[6]), i(c[7]), i(c[8]));
			if (!c[4].isEmpty()) {
				((IShapeUIModel) shapes.get(c[1] + "|" + c[4])).addChild(s);
			}
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "OPERAND": {
			// OPERAND diagram id fragment guard x y w h
			IInteractionOperand op = f.createInteractionOperand();
			op.setName(c[4]);
			IInteractionConstraint g = f.createInteractionConstraint();
			g.setName(c[4]);
			g.setConstraint(c[4]);
			op.setGuard(g);
			models.put(c[2], op);
			ICombinedFragment fr = (ICombinedFragment) models.get(c[3]);
			fr.addOperand(op);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), op);
			((IShapeUIModel) shapes.get(c[1] + "|" + c[3])).addChild(s);
			s.setBounds(i(c[5]), i(c[6]), i(c[7]), i(c[8]));
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "MSG": {
			// MSG diagram id from to text sort seq operand points
			IMessage m = f.createMessage();
			m.setName(c[5]);
			m.setSequenceNumber(c[7]);
			m.setFrom(models.get(c[3]));
			m.setTo(models.get(c[4]));
			if (c[3].equals(c[4])) {
				m.setType(IMessage.TYPE_SELF_MESSAGE);
			}
			switch (c[6]) {
			case "async":
				m.setActionType(f.createActionTypeSend());
				m.setAsynchronous(true);
				break;
			case "reply":
				m.setActionType(f.createActionTypeReturn());
				break;
			default:
				m.setActionType(f.createActionTypeCall());
			}
			if (!c[8].isEmpty()) {
				((IInteractionOperand) models.get(c[8])).addMessage(m);
			} else {
				frames.get(c[1]).addChild(m);
			}
			models.put(c[2], m);
			IDiagramElement conn = dm.createConnector(diagrams.get(c[1]), m,
					shapes.get(c[1] + "|" + c[3]), shapes.get(c[1] + "|" + c[4]), points(c[9]));
			conn.resetCaption();
			shapes.put(c[1] + "|" + c[2], conn);
			break;
		}
		case "STATE": {
			// STATE diagram id name parentPkg x y w h entry do exit
			IState2 st = f.createState2();
			st.setName(c[3]);
			if (!c[9].isEmpty()) {
				st.setEntry(activity(c[9]));
			}
			if (!c[10].isEmpty()) {
				st.setDoActivity(activity(c[10]));
			}
			models.put(c[2], st);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), st);
			s.setBounds(i(c[5]), i(c[6]), i(c[7]), i(c[8]));
			s.setRequestResetCaption(true);
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "INITIAL": {
			IInitialPseudoState p = f.createInitialPseudoState();
			models.put(c[2], p);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), p);
			s.setBounds(i(c[3]), i(c[4]), 20, 20);
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "FINAL": {
			IFinalState2 p = f.createFinalState2();
			models.put(c[2], p);
			IShapeUIModel s = (IShapeUIModel) dm.createDiagramElement(diagrams.get(c[1]), p);
			s.setBounds(i(c[3]), i(c[4]), 24, 24);
			shapes.put(c[1] + "|" + c[2], s);
			break;
		}
		case "TRANS": {
			// TRANS diagram id from to label points
			ITransition2 t = f.createTransition2();
			t.setName(c[5]);
			t.setFrom(models.get(c[3]));
			t.setTo(models.get(c[4]));
			models.put(c[2], t);
			IDiagramElement conn = dm.createConnector(diagrams.get(c[1]), t,
					shapes.get(c[1] + "|" + c[3]), shapes.get(c[1] + "|" + c[4]), points(c[6]));
			conn.setRequestResetCaption(true);
			shapes.put(c[1] + "|" + c[2], conn);
			break;
		}
		case "FRAME": {
			// FRAME diagram model: a see-through grouping shape behind the others
			IShapeUIModel s = (IShapeUIModel) shapes.get(c[1] + "|" + c[2]);
			s.getFillColor().setTransparency(100, true);
			s.sendToBack();
			break;
		}
		case "LAYOUT": {
			dm.layout(diagrams.get(c[1]), Integer.parseInt(c[2]));
			break;
		}
		default:
			System.out.println("[pruvision] unknown command " + c[0]);
		}
	}

	private IActivity activity(String text) {
		IActivity a = f.createActivity();
		a.setName(text);
		return a;
	}

	private void setType(IAttribute a, String type) {
		IModelElement t = models.get(type);
		if (t != null) {
			a.setType(t);
		} else {
			a.setType(type);
		}
	}

	private static int i(String s) {
		return Integer.parseInt(s.trim());
	}

	private static Point[] points(String s) {
		if (s == null || s.isEmpty()) {
			return null;
		}
		String[] parts = s.split(";");
		Point[] p = new Point[parts.length];
		for (int k = 0; k < parts.length; k++) {
			String[] xy = parts[k].split(",");
			p[k] = new Point(i(xy[0]), i(xy[1]));
		}
		return p;
	}
}
