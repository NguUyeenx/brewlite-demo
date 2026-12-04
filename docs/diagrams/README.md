# UML diagram sources and exports

The `.puml` files are the editable, authoritative sources for the diagrams. All five checked-in `.svg` previews were regenerated from their matching sources (`use-case-overview.puml`, `class-domain.puml`, `sequence-checkout.puml`, `activity-order-to-payment.puml`, `deployment.puml`) using PlantUML. After editing a source, run `java -jar plantuml.jar -tsvg <source>.puml`, name the generated export to match the `.puml` file, review it, and commit both files.
