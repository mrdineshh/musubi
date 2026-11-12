package com.econz.crm.contract;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

/** The bytes of a {@link ContractDocument}. */
@Entity
@Table(name = "contract_document_data")
@Getter
@Setter
@NoArgsConstructor
public class ContractDocumentData {

    @Id
    @Column(name = "document_id")
    private UUID documentId;

    @Column(nullable = false, columnDefinition = "bytea")
    private byte[] data;
}
